import { html } from './html.js';
import { useStore } from './store.js';
import { retryConnection } from './sync.js';
import { Button } from './ui/basics.js';
import { LogoMark } from './ui/frame.js';
import { Icon } from './ui/icons.js';

export const SECTIONS = [
  { id: 'chat', label: 'Чат', icon: 'chat' },
  { id: 'studio', label: 'Студия', icon: 'studio' },
  { id: 'gallery', label: 'Галерея', icon: 'gallery' },
  { id: 'teach', label: 'Обучение', icon: 'teach' },
  { id: 'settings', label: 'Ещё', icon: 'more' },
];

/** The five sections: tabs at the bottom on phones, a rail on the left on computers. */
export function Shell({ current, children }) {
  const name = useStore((s) => s.boot.app.name);
  const lost = useStore((s) => s.connection === 'lost');
  return html`<div class="shell">
    <nav class="tabs" aria-label="Разделы">
      <a class="tabs__logo" href="#/chat" aria-label=${name} title=${name}><${LogoMark} /></a>
      ${SECTIONS.map(
        ({ id, label, icon }) => html`<a key=${id} class="tabs__item" href=${`#/${id}`} aria-current=${id === current ? 'page' : undefined}>
          <${Icon} name=${icon} size=${24} /><span>${label}</span>
        </a>`,
      )}
    </nav>
    <main class="shell__main">
      ${lost
        ? html`<div class="offline" role="status">
            <${Icon} name="offline" size=${20} />
            <p>Нет связи. Подключаемся снова.</p>
            <${Button} kind="quiet" size="s" onClick=${retryConnection}>Повторить<//>
          </div>`
        : null}
      <div class="shell__screen">${children}</div>
    </main>
  </div>`;
}
