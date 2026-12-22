import { useEffect, useId, useLayoutEffect, useRef, useState } from '../../vendor/preact-hooks.js';
import { helpFor } from '../help.js';
import { cx, html } from '../html.js';
import { Icon } from './icons.js';

/** A button, or a link that looks like one when `href` is given. */
export function Button({ kind = 'plain', size = 'm', icon, busy = false, wide = false, href, children, class: className, ...rest }) {
  const classes = cx('btn', `btn--${kind}`, size === 's' && 'btn--s', wide && 'btn--wide', busy && 'is-busy', className);
  const inner = html`${busy ? html`<${Spinner} />` : icon ? html`<${Icon} name=${icon} size=${20} />` : null}<span class="btn__text">${children}</span>`;
  if (href) return html`<a class=${classes} href=${href} ...${outside(href)} ...${rest}>${inner}</a>`;
  return html`<button type="button" class=${classes} aria-busy=${busy || undefined} ...${rest} disabled=${rest.disabled || busy}>${inner}</button>`;
}

export function IconButton({ icon, label, active, kind = 'quiet', size = 'm', href, class: className, ...rest }) {
  const props = {
    class: cx('icon-btn', `icon-btn--${kind}`, size === 's' && 'icon-btn--s', active && 'is-active', className),
    'aria-label': label,
    title: label,
    ...rest,
  };
  if (href) return html`<a href=${href} ...${outside(href)} ...${props}><${Icon} name=${icon} /></a>`;
  return html`<button type="button" ...${props}><${Icon} name=${icon} /></button>`;
}

/** Links to other sites open in a new tab. */
export function outside(href) {
  return /^https?:/.test(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {};
}

export function Spinner({ label }) {
  return html`<span class="spinner" role=${label ? 'status' : undefined}>${label ? html`<span class="visually-hidden">${label}</span>` : null}</span>`;
}

/** Waiting for the first data of a screen. Appears late, so quick answers do not flash. */
export function Loading({ label = 'Загружаю' }) {
  return html`<div class="loading" role="status"><${Spinner} /><span>${label}</span></div>`;
}

/* Fields */

/** Label, control, hint and error in one block. `children` gets the ids it must use. */
export function Field({ label, hint, error, aside, children, class: className }) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = cx(error && errorId, hint && hintId) || undefined;
  return html`<div class=${cx('field', error && 'field--error', className)}>
    ${label ? html`<div class="field__top"><label class="field__label" for=${id}>${label}</label>${aside}</div>` : null}
    ${children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? 'true' : undefined })}
    ${error ? html`<p class="field__error" id=${errorId} role="alert">${error}</p>` : null}
    ${hint ? html`<p class="field__hint" id=${hintId}>${hint}</p>` : null}
  </div>`;
}

/** The same look for controls that are not one input: choices, files, lists. */
export function Group({ label, hint, aside, children, class: className }) {
  const id = useId();
  return html`<div class=${cx('field', className)} role="group" aria-labelledby=${id}>
    <div class="field__top"><span class="field__label" id=${id}>${label}</span>${aside}</div>
    ${children}
    ${hint ? html`<p class="field__hint">${hint}</p>` : null}
  </div>`;
}

export function TextField({ label, hint, error, aside, value, onInput, class: className, ...rest }) {
  return html`<${Field} ...${{ label, hint, error, aside, class: className }}>
    ${(ids) => html`<input class="input" type="text" value=${value} onInput=${(event) => onInput(event.currentTarget.value)} ...${ids} ...${rest} />`}
  <//>`;
}

export function TextArea({ label, hint, error, aside, class: className, ...rest }) {
  return html`<${Field} ...${{ label, hint, error, aside, class: className }}>
    ${(ids) => html`<${GrowingText} class="input textarea" ...${ids} ...${rest} />`}
  <//>`;
}

/** A text box that grows with its text. */
export function GrowingText({ value, onInput, inputRef, minRows = 3, ...rest }) {
  const own = useRef(null);
  const ref = inputRef ?? own;
  const grow = () => {
    const box = ref.current;
    if (!box) return; // the last measurement may come after the box has left the page
    box.style.height = 'auto';
    box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`;
  };
  useLayoutEffect(grow, [value]);
  useEffect(() => {
    let width = 0;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width === width) return;
      width = entry.contentRect.width;
      grow();
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return html`<textarea ref=${ref} rows=${minRows} value=${value} onInput=${(event) => onInput(event.currentTarget.value)} ...${rest} />`;
}

export function Switch({ label, hint, checked, onChange, disabled }) {
  const id = useId();
  return html`<label class=${cx('switch', disabled && 'is-disabled')}>
    <span class="switch__text">
      <span class="switch__label">${label}</span>
      ${hint ? html`<span class="switch__hint" id=${id}>${hint}</span>` : null}
    </span>
    <input
      type="checkbox"
      role="switch"
      checked=${checked}
      disabled=${disabled}
      aria-describedby=${hint ? id : undefined}
      onChange=${(event) => onChange(event.currentTarget.checked)}
    />
    <span class="switch__track" aria-hidden="true"><i /></span>
  </label>`;
}

export function Checkbox({ checked, onChange, children }) {
  return html`<label class="checkbox">
    <input type="checkbox" checked=${checked} onChange=${(event) => onChange(event.currentTarget.checked)} />
    <span class="checkbox__box" aria-hidden="true"><${Icon} name="check" size=${16} /></span>
    <span>${children}</span>
  </label>`;
}

/**
 * One choice of a few, all visible.
 * @param {{label:string, value:any, options:{id:any, label:string, icon?:string, note?:string}[], onChange:(id:any)=>void}} props
 */
export function Segmented({ label, value, options, onChange, compact = false, wrap = false, stacked = false }) {
  const name = useId();
  return html`<div class=${cx('segmented', compact && 'segmented--compact', wrap && 'segmented--wrap', stacked && 'segmented--stacked')} role="radiogroup" aria-label=${label}>
    ${options.map(
      (option) => html`<label key=${option.id} class="segmented__item">
        <input type="radio" name=${name} checked=${option.id === value} onChange=${() => onChange(option.id)} />
        <span class="segmented__face">
          ${option.icon ? html`<${Icon} name=${option.icon} size=${stacked ? 22 : 18} />` : null}
          <span class="segmented__label">${option.label}</span>
          ${option.note ? html`<span class="segmented__note numbers">${option.note}</span>` : null}
        </span>
      </label>`,
    )}
  </div>`;
}

export function Slider({ label, value, min, max, step = 1, format, onInput }) {
  return html`<${Field} label=${label} aside=${html`<output class="field__value numbers">${format(value)}</output>`}>
    ${(ids) => html`<input
      class="slider"
      type="range"
      min=${min}
      max=${max}
      step=${step}
      value=${value}
      style=${{ '--share': `${((value - min) / (max - min)) * 100}%` }}
      aria-valuetext=${format(value)}
      onInput=${(event) => onInput(Number(event.currentTarget.value))}
      ...${ids}
    />`}
  <//>`;
}

/** A small round label; with `onRemove` it can be taken away, with `onClick` it is a button. */
export function Chip({ icon, children, onRemove, removeLabel, onClick, active, ...rest }) {
  const inner = html`${icon ? html`<${Icon} name=${icon} size=${18} />` : null}<span class="truncate">${children}</span>`;
  if (onRemove) {
    return html`<span class="chip chip--removable" ...${rest}>
      ${inner}
      <button type="button" class="chip__remove" aria-label=${removeLabel} title=${removeLabel} onClick=${onRemove}><${Icon} name="close" size=${16} /></button>
    </span>`;
  }
  return html`<button type="button" class=${cx('chip', active && 'is-active')} onClick=${onClick} ...${rest}>${inner}</button>`;
}

/* Messages in place */

/** @param {{tone?:'plain'|'warning'|'danger'|'good', title?:string, action?:object}} props */
export function Notice({ tone = 'plain', title, children, action, class: className, ...rest }) {
  const icon = { plain: 'info', warning: 'warning', danger: 'alert', good: 'done' }[tone];
  return html`<div class=${cx('notice', `notice--${tone}`, className)} role=${tone === 'danger' ? 'alert' : undefined} ...${rest}>
    <${Icon} name=${icon} size=${20} class="notice__icon" />
    <div class="notice__body">
      ${title ? html`<p class="notice__title">${title}</p>` : null}
      ${children ? html`<div class="notice__text">${children}</div>` : null}
      ${action ? html`<div class="notice__actions">${action}</div>` : null}
    </div>
  </div>`;
}

/** An error from the API with everything a person can do about it. */
export function ErrorNotice({ error, onRetry, retryLabel = 'Повторить', children }) {
  const help = helpFor(error);
  const hasAction = onRetry || error.action || help || children;
  const action = html`
    ${onRetry ? html`<${Button} size="s" icon="retry" onClick=${onRetry}>${retryLabel}<//>` : null}
    ${help ? html`<${Button} size="s" href=${help.href}>${help.label}<//>` : null}
    ${error.action ? html`<${Button} size="s" icon="external" href=${error.action.url}>${error.action.label}<//>` : null}
    ${children}
  `;
  return html`<${Notice} tone="danger" action=${hasAction ? action : null}>${error.message}<//>`;
}

/** What a screen says when there is nothing on it yet. */
export function Empty({ title, children, action, small = false }) {
  return html`<div class=${cx('empty', small && 'empty--small')}>
    <h2 class="empty__title">${title}</h2>
    ${children ? html`<p class="empty__text">${children}</p>` : null}
    ${action ? html`<div class="empty__action">${action}</div>` : null}
  </div>`;
}

export function CopyButton({ text, label = 'Скопировать', size = 's', kind = 'plain' }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return undefined;
    const timer = setTimeout(() => setDone(false), 1800);
    return () => clearTimeout(timer);
  }, [done]);
  const copy = async () => setDone(await copyText(text));
  return html`<${Button} kind=${kind} size=${size} icon=${done ? 'check' : 'copy'} onClick=${copy}>${done ? 'Скопировано' : label}<//>`;
}

/** Returns true when the text is in the clipboard. */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // The clipboard needs https or localhost; an old way still works elsewhere.
    const box = document.createElement('textarea');
    box.value = text;
    box.className = 'visually-hidden';
    (document.querySelector('dialog[open]:last-of-type') ?? document.body).append(box);
    box.select();
    const ok = document.execCommand('copy');
    box.remove();
    return ok;
  }
}
