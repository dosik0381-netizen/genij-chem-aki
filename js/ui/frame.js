import { cx, html } from '../html.js';

/**
 * The four corner marks of a viewfinder, the sign of the app. Used only in the
 * logo, around a result that is being made, and around the chosen item.
 * @param {{mode?:'still'|'hunt'|'lock'}} props
 *   hunt = the corners slowly look for focus, lock = they snap to the edges and fade
 */
export function FocusFrame({ mode = 'still', class: className }) {
  return html`<span class=${cx('focus', `focus--${mode}`, className)} aria-hidden="true"><i /><i /><i /><i /></span>`;
}

/** The sign: an empty green frame, a place where a picture will appear. */
export function LogoMark({ label }) {
  return html`<span class="logo-mark" role=${label ? 'img' : undefined} aria-label=${label} aria-hidden=${label ? undefined : 'true'}><${FocusFrame} /></span>`;
}

/** The sign with the name that the owner has chosen for the app. */
export function Logo({ name, size = 'm' }) {
  return html`<span class=${`logo logo--${size}`}><${LogoMark} /><span class="logo__name">${name}</span></span>`;
}
