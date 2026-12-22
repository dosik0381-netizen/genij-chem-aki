import { useState } from '../../vendor/preact-hooks.js';
import { LIMITS, MEMORY_KINDS } from '../../shared/options.js';
import * as api from '../api.js';
import { attempt } from '../actions.js';
import { loadMemories, useLoad } from '../data.js';
import { isLocal } from '../engine.js';
import { cx, html } from '../html.js';
import { setState, useStore } from '../store.js';
import { capitalize, when } from '../text.js';
import { Button, Empty, ErrorNotice, IconButton, Loading, Segmented, TextArea } from '../ui/basics.js';
import { Dialog } from '../ui/dialog.js';
import { Menu } from '../ui/menu.js';

const KINDS = [
  { id: 'preference', label: 'Нравится' },
  { id: 'rule', label: 'Правило' },
  { id: 'fact', label: 'Факт' },
];
const PLACEHOLDERS = {
  preference: 'Люблю тёплые цвета и плёночное зерно',
  rule: 'На открытках всегда подписывай «От семьи Орловых»',
  fact: 'Мою собаку зовут Боня, она корги',
};
const SOURCES = { user: 'вы добавили', assistant: 'из разговора', ratings: 'из ваших оценок' };

const replace = (memory) => setState((s) => ({ memories: s.memories.map((item) => (item.id === memory.id ? memory : item)) }));

export function MemorySection() {
  const { error, reload } = useLoad(loadMemories);
  const memories = useStore((s) => s.memories);
  const own = (memories ?? []).filter((memory) => memory.source !== 'ratings');
  return html`
    <p class="lead">${isLocal()
      ? 'То, что вам нравится, и правила добавляются к описанию каждого фото. Факт добавляется, когда вы говорите о том же. Вместе с описанием записи уходят в сервисы фото и перевода.'
      : 'Ассистент помнит эти записи во всех чатах и применяет их сам.'}</p>
    <${AddMemory} full=${(memories?.length ?? 0) >= LIMITS.memoriesMax} />
    ${memories ? null : error ? html`<${ErrorNotice} error=${error} onRetry=${reload} />` : html`<${Loading} />`}
    ${memories && own.length === 0 ? html`<${Empty} small title="Память пуста">Напишите что-нибудь сами или скажите в чате «запомни».<//>` : null}
    ${own.length ? html`<ul class="memories">${own.map((memory) => html`<${MemoryRow} key=${memory.id} memory=${memory} />`)}</ul>` : null}
  `;
}

function AddMemory({ full }) {
  const [text, setText] = useState('');
  const [kind, setKind] = useState('preference');
  const [state, setLocal] = useState({ busy: false, error: null });
  const add = async (event) => {
    event.preventDefault();
    setLocal({ busy: true, error: null });
    try {
      const { memory } = await api.createMemory({ text: text.trim(), kind });
      setState((s) => ({ memories: [memory, ...(s.memories ?? []).filter((item) => item.id !== memory.id)] }));
      setText('');
      setLocal({ busy: false, error: null });
    } catch (error) {
      setLocal({ busy: false, error });
    }
  };
  if (full) return html`<p class="muted">Записей уже ${LIMITS.memoriesMax}, больше не поместится. Удалите лишние, чтобы добавить новые.</p>`;
  return html`<form class="panel" onSubmit=${add}>
    <${TextArea} label="Что запомнить" value=${text} onInput=${setText} minRows=${2} maxlength=${LIMITS.memoryMaxChars} placeholder=${PLACEHOLDERS[kind]} />
    <${Segmented} label="Что это" options=${KINDS} value=${kind} onChange=${setKind} />
    ${state.error ? html`<${ErrorNotice} error=${state.error} />` : null}
    <${Button} type="submit" kind="primary" busy=${state.busy} disabled=${text.trim().length < 2}>Запомнить<//>
  </form>`;
}

/** One note: on or off, edit, delete. */
export function MemoryRow({ memory }) {
  const [editing, setEditing] = useState(false);
  const toggle = async () => {
    replace({ ...memory, enabled: !memory.enabled });
    const saved = await attempt(() => api.patchMemory(memory.id, { enabled: !memory.enabled }));
    replace(saved ? saved.memory : memory);
  };
  const remove = () =>
    attempt(async () => {
      await api.deleteMemory(memory.id);
      setState((s) => ({ memories: s.memories.filter((item) => item.id !== memory.id) }));
    });
  const kind = memory.source === 'ratings' ? null : MEMORY_KINDS[memory.kind];
  const items = [
    { label: 'Изменить', icon: 'edit', onSelect: () => setEditing(true) },
    { label: 'Удалить', icon: 'trash', danger: true, onSelect: remove },
  ];
  return html`<li class=${cx('memory', !memory.enabled && 'is-off')}>
    <label class="memory__main">
      <input type="checkbox" role="switch" checked=${memory.enabled} onChange=${toggle} aria-label=${`Учитывать: ${memory.text}`} />
      <span class="switch__track" aria-hidden="true"><i /></span>
      <span class="memory__text wrap-anywhere"><span>${memory.text}</span>
        <span class="memory__source">${capitalize([kind, SOURCES[memory.source], when(memory.createdAt)].filter(Boolean).join(', '))}</span>
      </span>
    </label>
    <${Menu} title="Запись" items=${items} trigger=${(props) => html`<${IconButton} icon="more" label="Действия с записью" ...${props} />`} />
    ${editing ? html`<${EditMemory} memory=${memory} onClose=${() => setEditing(false)} />` : null}
  </li>`;
}

function EditMemory({ memory, onClose }) {
  const [text, setText] = useState(memory.text);
  const [state, setLocal] = useState({ busy: false, error: null });
  const save = async (event) => {
    event.preventDefault();
    setLocal({ busy: true, error: null });
    try {
      replace((await api.patchMemory(memory.id, { text: text.trim() })).memory);
      onClose();
    } catch (error) {
      setLocal({ busy: false, error });
    }
  };
  return html`<${Dialog} size="s" title="Изменить запись" toField onClose=${onClose}>
    <form class="stack" onSubmit=${save}>
      <${TextArea} label="Текст" value=${text} onInput=${setText} maxlength=${LIMITS.memoryMaxChars} autofocus />
      ${state.error ? html`<${ErrorNotice} error=${state.error} />` : null}
      <${Button} type="submit" kind="primary" wide busy=${state.busy} disabled=${text.trim().length < 2}>Сохранить<//>
    </form>
  <//>`;
}
