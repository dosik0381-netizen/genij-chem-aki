import { useEffect, useReducer, useRef } from '../../vendor/preact-hooks.js';
import { cx, html } from '../html.js';
import { Icon } from './icons.js';

const LIFETIME_MS = 6000;
const MAX_VISIBLE = 3;
let toasts = [];
let lastId = 0;
let changed = () => {};

/**
 * A short message that leaves by itself.
 * @param {{text:string, tone?:'plain'|'good'|'warning'|'danger', action?:{label:string, onSelect:() => void}, key?:string}} message
 *   key = a newer message with the same key replaces the old one
 */
export function toast({ text, tone = 'plain', action = null, key = text }) {
  lastId += 1;
  toasts = [...toasts.filter((item) => item.key !== key), { id: lastId, text, tone, action, key }].slice(-MAX_VISIBLE);
  changed();
}

export const toastError = (error, action = null) =>
  toast({ text: error.message, tone: 'danger', action: action ?? (error.action && { label: error.action.label, onSelect: () => window.open(error.action.url, '_blank', 'noopener') }) });

function dismiss(id) {
  toasts = toasts.filter((item) => item.id !== id);
  changed();
}

/** The top layer is ordered by opening time: open again to stay above dialogs. */
export function raiseToasts() {
  const box = document.getElementById('toasts');
  if (!box?.showPopover) return;
  if (box.matches(':popover-open')) box.hidePopover();
  if (toasts.length > 0) box.showPopover();
}

/** Lives once at the root of the page, above every window. */
export function ToastHost() {
  const [, update] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    changed = update;
    return () => (changed = () => {});
  }, []);
  useEffect(raiseToasts, [toasts]);
  return html`<p class="visually-hidden" role="status">${toasts.at(-1)?.text}</p>
    <div id="toasts" class="toasts" popover="manual">${toasts.map((item) => html`<${Toast} key=${item.id} item=${item} />`)}</div>`;
}

function Toast({ item }) {
  const timer = useRef(0);
  const start = () => (timer.current = setTimeout(() => dismiss(item.id), item.action ? LIFETIME_MS * 1.5 : LIFETIME_MS));
  const pause = () => clearTimeout(timer.current);
  useEffect(() => (start(), pause), []);
  const icon = { good: 'done', warning: 'warning', danger: 'alert' }[item.tone];
  return html`<div class=${cx('toast', `toast--${item.tone}`)} onPointerEnter=${pause} onPointerLeave=${start} onFocusIn=${pause} onFocusOut=${start}>
    ${icon ? html`<${Icon} name=${icon} size=${20} class="toast__icon" />` : null}
    <p class="toast__text">${item.text}</p>
    ${item.action
      ? html`<button type="button" class="toast__action" onClick=${() => (dismiss(item.id), item.action.onSelect())}>${item.action.label}</button>`
      : null}
    <button type="button" class="toast__close" aria-label="Скрыть" onClick=${() => dismiss(item.id)}><${Icon} name="close" size=${18} /></button>
  </div>`;
}
