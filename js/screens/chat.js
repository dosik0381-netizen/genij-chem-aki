import { useEffect, useState } from '../../vendor/preact-hooks.js';
import { LIMITS } from '../../shared/options.js';
import { ChatList, ChatMenu, chatTitle } from '../chat/chat-list.js';
import { Composer } from '../chat/composer.js';
import { Ideas } from '../chat/ideas.js';
import { Thread } from '../chat/thread.js';
import { useBottom } from '../chat/use-bottom.js';
import { draftUploads, getDraft } from '../drafts.js';
import { isLocal, useFree } from '../engine.js';
import { cx, html } from '../html.js';
import { focusComposer } from '../job/places.js';
import { useStore } from '../store.js';
import { firstName } from '../text.js';
import { IconButton } from '../ui/basics.js';
import { Dialog } from '../ui/dialog.js';
import { Icon } from '../ui/icons.js';
import { Page, Split } from './page.js';

export function ChatScreen({ chatId }) {
  const chat = useStore((s) => s.chats?.find((item) => item.id === chatId));
  const [drawer, setDrawer] = useState(false);
  const bottom = useBottom();
  const drop = useDrop((files) => draftUploads(chatId).add(files, { room: LIMITS.attachmentsMax - getDraft(chatId).assetIds.length }));
  // A conversation opens at its end, the empty chat at its beginning.
  useEffect(() => (chatId ? bottom.toBottom() : bottom.toTop()), [chatId]);

  const title = chatId ? chatTitle(chat) : 'Новый чат';
  const lead = html`<${IconButton} icon="list" label="Все чаты" class="only-narrow" onClick=${() => setDrawer(true)} />`;
  const actions = html`
    ${chatId ? html`<${IconButton} icon="compose" label="Новый чат" class="only-narrow" href="#/chat" />` : null}
    ${chat ? html`<${ChatMenu} chat=${chat} trigger=${(props) => html`<${IconButton} icon="more" label="Действия с чатом" ...${props} />`} />` : null}
  `;
  const foot = html`<div class="chat-foot">
    ${chatId && bottom.away
      ? html`<button type="button" class="to-bottom" aria-label="К последним сообщениям" title="К последним сообщениям" onClick=${() => bottom.toBottom(true)}><${Icon} name="arrow-down" size=${20} /></button>`
      : null}
    <${Composer} chatId=${chatId} onSent=${() => bottom.toBottom()} />
  </div>`;

  return html`<${Split} label="Чаты" side=${html`<${ChatList} current=${chatId} />`}>
    <${Page} class=${cx('chat', drop.over && 'is-over')} title=${title} lead=${lead} actions=${actions} foot=${foot} scrollRef=${bottom.ref} onScroll=${bottom.onScroll} ...${drop.handlers}>
      <div class="chat__inner">${chatId ? html`<${Thread} key=${chatId} chatId=${chatId} keepPlace=${bottom.keepPlace} />` : html`<${Hello} />`}</div>
      ${drop.over ? html`<p class="chat__drop" aria-hidden="true">Отпустите, чтобы прикрепить</p>` : null}
    <//>
    ${drawer ? html`<${Dialog} title="Чаты" class="drawer" onClose=${() => setDrawer(false)}><${ChatList} current=${chatId} onOpen=${() => setDrawer(false)} /><//>` : null}
  <//>`;
}

function Hello() {
  const name = useStore((s) => firstName(s.user));
  const free = useFree();
  return html`<div class="hello">
    <h2 class="hello__title">${name ? `Здравствуйте, ${name}` : 'Здравствуйте'}</h2>
    <p class="hello__text">${free
      ? 'Напишите обычными словами, какое фото нужно. Готовое или своё фото можно оживить: получится короткий ролик с движением камеры.'
      : 'Напишите обычными словами, какое фото или видео нужно. Можно приложить свои снимки и попросить что-то изменить.'}</p>
    ${isLocal() ? html`<p class="small muted">Фото и чаты хранятся только в этом браузере на этом устройстве. Нужное скачивайте.</p>` : null}
    <${Ideas} onReady=${focusComposer} />
  </div>`;
}

/** Files dropped anywhere on the chat go to the message box. */
function useDrop(onFiles) {
  const [over, setOver] = useState(false);
  const handlers = {
    onDragOver: (event) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      setOver(true);
    },
    onDragLeave: (event) => !event.currentTarget.contains(event.relatedTarget) && setOver(false),
    onDrop: (event) => {
      if (event.dataTransfer.files.length === 0) return;
      event.preventDefault();
      setOver(false);
      onFiles([...event.dataTransfer.files]);
    },
  };
  return { over, handlers };
}
