import { cx, html } from '../html.js';
import { IconButton } from '../ui/basics.js';

/**
 * One screen: a slim bar with the title and actions, a scrolling part, and an
 * optional fixed part below it.
 */
export function Page({ title, onBack, lead, actions, children, foot, scrollRef, onScroll, class: className, ...rest }) {
  return html`<section class=${cx('page', className)} ...${rest}>
    <header class="bar">
      ${onBack ? html`<${IconButton} icon="back" label="Назад" class="bar__back" onClick=${onBack} />` : null} ${lead}
      <h1 class="bar__title truncate">${title}</h1>
      <div class="bar__actions">${actions}</div>
    </header>
    <div class="page__scroll" data-scroll ref=${scrollRef} onScroll=${onScroll}>${children}</div>
    ${foot}
  </section>`;
}

/** Two columns on wide screens; phones show either the list or the content. */
export function Split({ side, children, showSide = false, label }) {
  return html`<div class=${cx('split', showSide && 'split--side')}>
    <aside class="split__side" aria-label=${label}>${side}</aside>
    <div class="split__main">${children}</div>
  </div>`;
}

/** A row that opens a section of a screen. */
export function NavList({ items, current, label }) {
  return html`<nav class="nav-list" aria-label=${label}>
    ${items.map(
      ({ id, title, text, icon, href }) => html`<a key=${id} href=${href} class="nav-list__item" aria-current=${id === current ? 'page' : undefined}>
        ${icon}
        <span class="nav-list__text"><span class="nav-list__title">${title}</span>${text ? html`<span class="nav-list__hint">${text}</span>` : null}</span>
      </a>`,
    )}
  </nav>`;
}
