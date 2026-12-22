import { useEffect, useRef } from '../../vendor/preact-hooks.js';
import { isLocal } from '../engine.js';
import { cx, html } from '../html.js';
import { AboutYou } from '../teach/about.js';
import { CharactersSection } from '../teach/characters.js';
import { MemorySection } from '../teach/memory.js';
import { StylesSection } from '../teach/styles.js';
import { TasteSection } from '../teach/taste.js';
import { Icon } from '../ui/icons.js';
import { NavList, Page, Split } from './page.js';

const SECTIONS = [
  { id: 'about', label: 'О вас', hint: 'пожелания и привычные настройки', icon: 'user', View: AboutYou },
  { id: 'memory', label: 'Память', hint: 'факты и правила для всех чатов', icon: 'memory', View: MemorySection },
  { id: 'styles', label: 'Стили', hint: 'готовые и обученные на примерах', icon: 'style', View: StylesSection },
  { id: 'characters', label: 'Герои', hint: 'люди, питомцы, товары, логотипы', icon: 'users', View: CharactersSection },
  { id: 'taste', label: 'Вкус', hint: 'выводы из ваших оценок', icon: 'like', View: TasteSection },
];

/** Looking at pictures and drawing conclusions from ratings need a key, and the version without a server has no keys. */
const sections = () => (isLocal() ? SECTIONS.filter(({ id }) => ['about', 'memory', 'styles'].includes(id)).map((item) => ({ ...item, hint: LOCAL_HINTS[item.id] })) : SECTIONS);
const LOCAL_HINTS = { about: 'привычные настройки', memory: 'что добавлять к описаниям фото', styles: 'готовые и ваши' };
const howItLearns = () =>
  isLocal()
    ? 'Сама нейросеть не меняется: стили и записи добавляются к описанию. Любую запись можно убрать, и всё станет как раньше.'
    : 'Ассистент учится на примерах, заметках и оценках. Сама нейросеть при этом не меняется, поэтому любую запись можно убрать, и всё станет как раньше.';

/** Everything the assistant learns from. */
export function TeachScreen({ section }) {
  const list = sections();
  const current = list.find((item) => item.id === section) ?? list[0];
  const { View } = current;
  const tabs = useRef(null);
  useEffect(() => tabs.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }), [current.id]);
  const side = html`<div class="side">
    <h2 class="side__title">Обучение</h2>
    <${NavList}
      label="Разделы обучения"
      current=${current.id}
      items=${list.map(({ id, label, hint, icon }) => ({ id, title: label, text: hint, icon: html`<${Icon} name=${icon} />`, href: `#/teach/${id}` }))}
    />
    <p class="side__note small muted">${howItLearns()}</p>
  </div>`;
  return html`<${Split} label="Разделы обучения" side=${side}>
    <${Page} class="teach" title="Обучение">
      <div class="column">
        <nav class="sections only-narrow" aria-label="Разделы обучения" ref=${tabs}>
          ${list.map(({ id, label }) => html`<a key=${id} href=${`#/teach/${id}`} class=${cx('chip', id === current.id && 'is-active')} aria-current=${id === current.id ? 'page' : undefined}>${label}</a>`)}
        </nav>
        <h2 class="column__title only-wide">${current.label}</h2>
        <${View} key=${current.id} />
        <p class="small muted only-narrow">${howItLearns()}</p>
      </div>
    <//>
  <//>`;
}
