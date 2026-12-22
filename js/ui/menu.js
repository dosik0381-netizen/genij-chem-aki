import { useLayoutEffect, useRef, useState } from '../../vendor/preact-hooks.js';
import { cx, html } from '../html.js';
import { outside } from './basics.js';
import { Icon } from './icons.js';

const WIDE = matchMedia('(min-width: 700px)');
const EDGE = 8;

/**
 * A button that opens a list of actions: a sheet on phones, a small panel next
 * to the button on wide screens.
 * @param {{items:({label:string, icon?:string, hint?:string, onSelect?:() => void, href?:string, download?:string, danger?:boolean}|null|false)[],
 *   title:string, trigger:(props:object) => any}} props
 */
export function Menu({ items, title, trigger }) {
  const [anchor, setAnchor] = useState(null);
  const open = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setAnchor(event.currentTarget);
  };
  return html`${trigger({ onClick: open, 'aria-haspopup': 'menu', 'aria-expanded': Boolean(anchor) })}
  ${anchor ? html`<${MenuPanel} anchor=${anchor} title=${title} items=${items.filter(Boolean)} onClose=${() => setAnchor(null)} />` : null}`;
}

function MenuPanel({ anchor, title, items, onClose }) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    if (WIDE.matches) place(dialog, anchor.getBoundingClientRect());
    dialog.querySelector('[role="menuitem"]')?.focus({ preventScroll: true });
    const close = () => onClose();
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('resize', close);
      if (dialog.open) dialog.close();
      if (anchor.isConnected) anchor.focus({ preventScroll: true });
    };
  }, []);

  const onKeyDown = (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    const entries = [...ref.current.querySelectorAll('[role="menuitem"]')];
    const at = entries.indexOf(document.activeElement);
    const target = step ? entries.at((at + step) % entries.length) : { Home: entries[0], End: entries.at(-1) }[event.key];
    if (!target) return;
    event.preventDefault();
    target.focus();
  };

  return html`<dialog
    ref=${ref}
    class="menu"
    aria-label=${title}
    onCancel=${(event) => (event.preventDefault(), onClose())}
    onClose=${onClose}
    onClick=${(event) => (event.stopPropagation(), event.target === ref.current && onClose())}
    onKeyDown=${onKeyDown}
  >
    <div class="menu__list" role="menu" aria-label=${title}>
      <p class="menu__title" aria-hidden="true">${title}</p>
      ${items.map((item) => {
        const inner = html`${item.icon ? html`<${Icon} name=${item.icon} />` : null}
          <span class="menu__text"><span>${item.label}</span>${item.hint ? html`<span class="menu__hint">${item.hint}</span>` : null}</span>`;
        const props = {
          key: item.label,
          role: 'menuitem',
          class: cx('menu__item', item.danger && 'menu__item--danger'),
          onClick: () => {
            onClose();
            item.onSelect?.();
          },
        };
        return item.href
          ? html`<a href=${item.href} download=${item.download} ...${outside(item.href)} ...${props}>${inner}</a>`
          : html`<button type="button" ...${props}>${inner}</button>`;
      })}
    </div>
  </dialog>`;
}

/** Below the button if there is room, otherwise above; never outside of the window. */
function place(dialog, box) {
  const { offsetWidth: width, offsetHeight: height } = dialog;
  const left = box.right - width >= EDGE ? box.right - width : box.left;
  const below = box.bottom + 6;
  const top = below + height + EDGE <= innerHeight ? below : box.top - 6 - height;
  dialog.style.left = `${Math.max(EDGE, Math.min(left, innerWidth - width - EDGE))}px`;
  dialog.style.top = `${Math.max(EDGE, Math.min(top, innerHeight - height - EDGE))}px`;
}
