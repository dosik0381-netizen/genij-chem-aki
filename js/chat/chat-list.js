import { useState } from '../../vendor/preact-hooks.js';
import * as api from '../api.js';
import { attempt, deleteChat } from '../actions.js';
import { loadChats, useLoad } from '../data.js';
import { html } from '../html.js';
import { putChat, useStore } from '../store.js';
import { dayGroup } from '../text.js';
import { Button, ErrorNotice, IconButton, Loading, TextField } from '../ui/basics.js';
import { Dialog } from '../ui/dialog.js';
import { Menu } from '../ui/menu.js';

export const chatTitle = (chat) => chat?.title || 'Новый чат';

export function ChatList({ current, onOpen }) {
  const { error, reload } = useLoad(loadChats);
  const chats = useStore((s) => s.chats);
  const groups = Object.groupBy ? Object.groupBy(chats ?? [], (chat) => dayGroup(chat.updatedAt)) : groupBy(chats ?? []);
  return html`<nav class="chats" aria-label="Чаты">
    <a class="btn btn--plain btn--wide chats__new" href="#/chat" aria-current=${current ? undefined : 'page'} onClick=${onOpen}><span class="btn__text">Новый чат</span></a>
    ${chats ? null : error ? html`<${ErrorNotice} error=${error} onRetry=${reload} />` : html`<${Loading} />`}
    ${chats?.length === 0 ? html`<p class="chats__empty small muted">Здесь появятся ваши чаты.</p>` : null}
    ${Object.entries(groups).map(
      ([title, items]) => html`<section key=${title} class="chats__group">
        <h2 class="chats__day">${title}</h2>
        <ul>${items.map((chat) => html`<${ChatRow} key=${chat.id} chat=${chat} active=${chat.id === current} onOpen=${onOpen} />`)}</ul>
      </section>`,
    )}
  </nav>`;
}

function ChatRow({ chat, active, onOpen }) {
  return html`<li class="chats__row">
    <a class="chats__link truncate" href=${`#/chat/${chat.id}`} aria-current=${active ? 'page' : undefined} onClick=${onOpen}>${chatTitle(chat)}</a>
    <${ChatMenu} chat=${chat} trigger=${(props) => html`<${IconButton} icon="more" size="s" label=${`Действия с чатом «${chatTitle(chat)}»`} ...${props} />`} />
  </li>`;
}

/** Rename and delete; the button is drawn by the caller. */
export function ChatMenu({ chat, trigger }) {
  const [renaming, setRenaming] = useState(false);
  const items = [
    { label: 'Переименовать', icon: 'edit', onSelect: () => setRenaming(true) },
    { label: 'Удалить чат', icon: 'trash', danger: true, onSelect: () => deleteChat(chat) },
  ];
  return html`<${Menu} title=${chatTitle(chat)} items=${items} trigger=${trigger} />
    ${renaming ? html`<${RenameDialog} chat=${chat} onClose=${() => setRenaming(false)} />` : null}`;
}

function RenameDialog({ chat, onClose }) {
  const [title, setTitle] = useState(chat.title);
  const save = async (event) => {
    event.preventDefault();
    onClose();
    if (title.trim() !== chat.title) await attempt(async () => putChat((await api.patchChat(chat.id, { title: title.trim() })).chat));
  };
  return html`<${Dialog} size="s" title="Переименовать чат" toField onClose=${onClose}>
    <form class="stack" onSubmit=${save}>
      <${TextField} label="Название" value=${title} onInput=${setTitle} maxlength="120" autofocus />
      <${Button} type="submit" kind="primary" wide disabled=${!title.trim()}>Сохранить<//>
    </form>
  <//>`;
}

function groupBy(chats) {
  const groups = {};
  for (const chat of chats) (groups[dayGroup(chat.updatedAt)] ??= []).push(chat);
  return groups;
}
