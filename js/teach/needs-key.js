/** Without a key the assistant knows only simple commands: it cannot look at pictures or draw conclusions. */
import { isLocal, useSmartBrain } from '../engine.js';
import { html } from '../html.js';
import { useStore } from '../store.js';
import { Button, Notice } from '../ui/basics.js';

export const useIsSimple = () => !useSmartBrain();

/** One line about what the free key adds, with the way to add it. */
export function KeyNotice({ children, onLeave }) {
  const isOwner = useStore((s) => s.user?.role === 'owner');
  if (isLocal()) return null; // there is no place for a key
  return html`<${Notice} action=${isOwner ? html`<${Button} size="s" icon="key" href="#/settings/keys" onClick=${onLeave}>Добавить бесплатный ключ<//>` : null}>
    ${children} ${isOwner ? 'Карта для ключа не нужна.' : 'Ключ может добавить владелец.'}
  <//>`;
}
