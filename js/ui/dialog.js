import { useEffect, useId, useLayoutEffect, useRef, useState } from '../../vendor/preact-hooks.js';
import { cx, html } from '../html.js';
import { Button, IconButton } from './basics.js';
import { raiseToasts } from './toast.js';

/**
 * A window over the page: a sheet from the bottom on phones, a panel in the
 * middle on wide screens. The browser's own <dialog> keeps the focus inside,
 * closes on Esc and on the phone's back gesture; focus returns to the opener.
 * @param {{title:string, onClose:() => void, footer?:any, size?:'s'|'m'|'l'|'full', bare?:boolean, toField?:boolean,
 *   mayClose?:() => boolean | Promise<boolean>}} props
 *   bare = no header; the content must have its own close button
 *   toField = the focus goes to the field marked `autofocus`, not to the title
 *   mayClose = asked before the window closes by Esc, a press outside or the cross
 */
export function Dialog({ title, onClose, children, footer, size = 'm', bare = false, toField = false, mayClose = () => true, class: className }) {
  const ref = useRef(null);
  const closing = useRef(false);
  const titleId = useId();
  const latest = useRef(onClose);
  latest.current = onClose;

  useLayoutEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog.showModal();
    raiseToasts();
    return () => {
      closing.current = true;
      if (dialog.open) dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  const close = async () => {
    if (closing.current || !(await mayClose()) || closing.current) return;
    closing.current = true;
    ref.current.classList.add('is-closing');
    setTimeout(() => latest.current(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 130);
  };
  const cancel = (event) => {
    // A closed file picker inside the window sends the same event.
    if (event.target !== ref.current) return;
    event.preventDefault();
    close();
  };
  // Only a press that starts and ends outside closes the window, so selecting text cannot.
  const pressedOutside = useRef(false);

  return html`<dialog
    ref=${ref}
    class=${cx('dialog', `dialog--${size}`, className)}
    aria-labelledby=${bare ? undefined : titleId}
    aria-label=${bare ? title : undefined}
    onCancel=${cancel}
    onClose=${() => !closing.current && latest.current()}
    onPointerDown=${(event) => (pressedOutside.current = event.target === ref.current)}
    onClick=${(event) => event.target === ref.current && pressedOutside.current && close()}
  >
    <div class="dialog__panel">
      ${bare
        ? children
        : html`<header class="dialog__head">
              <h2 class="dialog__title" id=${titleId} tabindex="-1" autofocus=${!toField}>${title}</h2>
              <${IconButton} icon="close" label="Закрыть" onClick=${close} />
            </header>
            <div class="dialog__body" data-scroll>${children}</div>
            ${footer ? html`<footer class="dialog__foot">${footer}</footer>` : null}`}
    </div>
  </dialog>`;
}

/* Questions that any code can ask */

let showQuestion = null;

/**
 * Ask before doing something that cannot be undone.
 * @param {{title:string, text?:string, confirm:string, danger?:boolean, typed?:string}} question
 *   typed = a word the person must type to confirm
 * @returns {Promise<boolean>}
 */
export function ask(question) {
  return new Promise((resolve) => showQuestion?.({ ...question, resolve }));
}

/** Lives once at the root of the page. */
export function QuestionHost() {
  const [question, setQuestion] = useState(null);
  const [typed, setTyped] = useState('');
  const typedId = useId();
  useEffect(() => {
    showQuestion = (next) => (setTyped(''), setQuestion(next));
    return () => (showQuestion = null);
  }, []);
  if (!question) return null;
  const answer = (value) => () => {
    setQuestion(null);
    question.resolve(value);
  };
  const ready = !question.typed || typed.trim().toLocaleLowerCase('ru') === question.typed.toLocaleLowerCase('ru');
  return html`<${Dialog}
    key=${question.title}
    size="s"
    toField=${Boolean(question.typed)}
    title=${question.title}
    onClose=${answer(false)}
    footer=${html`<${Button} onClick=${answer(false)}>Отмена<//>
      <${Button} kind=${question.danger ? 'danger' : 'primary'} disabled=${!ready} onClick=${answer(true)}>${question.confirm}<//>`}
  >
    ${question.text ? html`<p>${question.text}</p>` : null}
    ${question.typed
      ? html`<div class="field">
          <label class="field__label" for=${typedId}>Чтобы подтвердить, напишите: ${question.typed}</label>
          <input class="input" id=${typedId} value=${typed} autocomplete="off" autofocus onInput=${(event) => setTyped(event.currentTarget.value)} />
        </div>`
      : null}
  <//>`;
}
