import { Fragment, createContext, h, render } from '../vendor/preact.js';
import htm from '../vendor/htm.js';

export const html = htm.bind(h);
export { Fragment, createContext, render };

/** Join class names, skipping empty ones. */
export const cx = (...names) => names.filter(Boolean).join(' ');
