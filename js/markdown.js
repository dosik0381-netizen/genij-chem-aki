/** Text from the assistant: Markdown -> clean HTML. Nothing in it can run code or load a picture. */
import { useMemo } from '../vendor/preact-hooks.js';
import { Marked } from '../vendor/marked.js';
import DOMPurify from '../vendor/purify.js';
import { html } from './html.js';

const marked = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    // The page already has a title, so headings in an answer start two levels lower.
    heading({ tokens, depth }) {
      const tag = `h${Math.min(6, depth + 2)}`;
      return `<${tag}>${this.parser.parseInline(tokens)}</${tag}>`;
    },
    image: ({ text }) => escape(text),
  },
});

const RULES = {
  ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'del', 'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'h3', 'h4', 'h5', 'h6', 'a', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
  ALLOWED_ATTR: ['href', 'title', 'start'],
  ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|tel:)/i,
};

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName !== 'A') return;
  node.setAttribute('target', '_blank');
  node.setAttribute('rel', 'noopener noreferrer');
});

/** While an answer is being written only its last block changes, so the others are not parsed again. */
export function Markdown({ text }) {
  const blocks = useMemo(() => marked.lexer(text).filter((token) => token.type !== 'space'), [text]);
  return html`<div class="prose wrap-anywhere">${blocks.map((token, i) => html`<${Block} key=${i} token=${token} />`)}</div>`;
}

function Block({ token }) {
  const clean = useMemo(() => DOMPurify.sanitize(marked.parser([token]), RULES), [token.type, token.raw]);
  const wide = token.type === 'table' || token.type === 'code';
  return html`<div class=${wide ? 'prose__block prose__block--wide' : 'prose__block'} dangerouslySetInnerHTML=${{ __html: clean }} />`;
}

function escape(text) {
  return text.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);
}
