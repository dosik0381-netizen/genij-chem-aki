import { useState } from '../../vendor/preact-hooks.js';
import * as api from '../api.js';
import { attempt } from '../actions.js';
import { loadMemories, useAssets, useLoad } from '../data.js';
import { isLocal } from '../engine.js';
import { cx, html } from '../html.js';
import { JobCard } from '../job/card.js';
import { Markdown } from '../markdown.js';
import { getState, putMessage, setState, useStore } from '../store.js';
import { count, seconds } from '../text.js';
import { ErrorNotice, IconButton, Spinner, copyText } from '../ui/basics.js';
import { Icon } from '../ui/icons.js';
import { Thumb, altOf } from '../ui/picture.js';
import { useNames } from '../ui/pickers.js';
import { toast } from '../ui/toast.js';

export function Message({ message, last }) {
  return message.role === 'user' ? html`<${Question} message=${message} />` : html`<${Answer} message=${message} last=${last} />`;
}

/* From the person */

function Question({ message }) {
  const files = message.parts.filter((part) => part.type === 'asset').map((part) => part.assetId);
  const text = message.parts.filter((part) => part.type === 'text').map((part) => part.text).join('\n');
  return html`<article class="said" aria-label="Вы">
    ${files.length ? html`<${SentFiles} ids=${files} chatId=${message.chatId} />` : null}
    ${text ? html`<p class="said__text wrap-anywhere">${text}</p>` : null}
    <${Choices} meta=${message.meta} />
  </article>`;
}

function SentFiles({ ids, chatId }) {
  const assets = useAssets(ids);
  const gone = useStore((s) => s.gone);
  const missing = ids.filter((id) => gone[id]).length;
  const open = (asset) => setState({ viewer: { ids: assets.map(({ id }) => id), id: asset.id, place: { kind: 'chat', chatId } } });
  return html`<div class=${cx('sent', ids.length === 1 && 'sent--one')}>
    ${assets.map((asset) => html`<button key=${asset.id} type="button" class="sent__item" aria-label=${`Открыть: ${altOf(asset)}`} onClick=${() => open(asset)}><${Thumb} asset=${asset} /></button>`)}
    ${missing ? html`<span class="sent__gone small muted">${count(missing, 'файл удалён', 'файла удалено', 'файлов удалено')}</span>` : null}
  </div>`;
}

/** What was chosen next to the message box, in a small line. */
function Choices({ meta }) {
  const names = useNames({ styleId: meta?.styleId, characterIds: meta?.characterIds ?? [] });
  const params = meta?.params ?? {};
  const list = [
    { image: 'фото', video: 'видео' }[meta?.mode],
    params.imageAspect,
    params.imageSize,
    params.imageCount > 1 && count(params.imageCount, 'вариант', 'варианта', 'вариантов'),
    params.videoAspect !== params.imageAspect && params.videoAspect,
    params.videoResolution === '4k' ? '4K' : params.videoResolution,
    params.videoDurationS && seconds(params.videoDurationS),
    names.style && `стиль «${names.style.name}»`,
    ...names.characters.map((item) => item.name),
  ].filter(Boolean);
  return list.length ? html`<p class="said__choices small muted">${list.join(', ')}</p>` : null;
}

/* From the assistant */

function Answer({ message, last }) {
  const activity = useStore((s) => s.activity[message.id]);
  const writing = message.status === 'streaming';
  const text = message.parts.filter((part) => part.type === 'text').map((part) => part.text).join('\n\n');
  const lastPart = message.parts.at(-1);
  const label = writing && (activity ?? (lastPart?.type === 'text' && lastPart.text ? null : 'Думаю'));
  return html`<article class="answer" aria-label="Ассистент" aria-busy=${writing}>
    ${message.parts.map((part, i) => html`<${Part} key=${i} part=${part} message=${message} />`)}
    ${label ? html`<p class="answer__activity"><${Spinner} /><span>${label}</span></p>` : null}
    ${message.status === 'stopped' ? html`<p class="small muted">Ответ остановлен.</p>` : null}
    ${message.status === 'error'
      ? html`<${ErrorNotice} error=${message.error ?? { message: 'Ассистент не смог ответить.' }} onRetry=${last ? () => again(message) : null} />`
      : null}
    ${writing || !text ? null : html`<${AnswerTools} message=${message} text=${text} last=${last} />`}
  </article>`;
}

function Part({ part, message }) {
  if (part.type === 'text') return part.text ? html`<${Markdown} text=${part.text} />` : null;
  if (part.type === 'job') return html`<${JobPart} id=${part.jobId} chatId=${message.chatId} />`;
  if (part.type === 'memory') return html`<${MemoryNote} part=${part} />`;
  if (part.type === 'style') {
    return html`<p class="note"><${Icon} name="style" size=${18} /><span>Сохранил стиль «${part.name}»</span><a href="#/teach/styles">Открыть</a></p>`;
  }
  return null;
}

function JobPart({ id, chatId }) {
  const job = useStore((s) => s.jobs[id]);
  return job ? html`<${JobCard} job=${job} place=${{ kind: 'chat', chatId }} />` : null;
}

function MemoryNote({ part }) {
  useLoad(loadMemories);
  const kept = useStore((s) => !s.memories || s.memories.some((memory) => memory.id === part.memoryId));
  const [busy, setBusy] = useState(false);
  if (part.action === 'removed') return html`<p class="note"><${Icon} name="memory" size=${18} /><span>Забыл: ${part.text}</span></p>`;
  const undo = async () => {
    setBusy(true);
    await attempt(async () => {
      await api.deleteMemory(part.memoryId);
      setState((s) => ({ memories: s.memories && s.memories.filter((memory) => memory.id !== part.memoryId) }));
    });
    setBusy(false);
  };
  return html`<p class=${cx('note', !kept && 'note--off')}>
    <${Icon} name="memory" size=${18} />
    <span class="wrap-anywhere">Запомнил: ${part.text}</span>
    ${kept ? html`<button type="button" class="note__action" disabled=${busy} onClick=${undo}>Отменить</button>` : html`<span class="muted">удалено</span>`}
  </p>`;
}

/** Copy, ask again, and a rating for answers that are only words: pictures have their own marks. */
function AnswerTools({ message, text, last }) {
  // Without a server nobody learns from ratings.
  const onlyWords = !isLocal() && message.status === 'done' && !message.parts.some((part) => part.type === 'job');
  const copy = async () => ((await copyText(text)) ? toast({ text: 'Ответ скопирован' }) : toast({ text: 'Браузер не разрешил копирование.', tone: 'warning' }));
  const rate = (value) => {
    const rating = message.rating === value ? 0 : value;
    return attempt(async () => putMessage((await api.rateMessage(message.id, rating)).message));
  };
  const mark = (value, icon, label) => html`<${IconButton}
    size="s"
    icon=${message.rating === value ? `${icon}-on` : icon}
    label=${label}
    active=${message.rating === value}
    aria-pressed=${message.rating === value}
    onClick=${() => rate(value)}
  />`;
  return html`<div class="answer__tools">
    <${IconButton} size="s" icon="copy" label="Скопировать ответ" onClick=${copy} />
    ${last && message.status !== 'error' ? html`<${IconButton} size="s" icon="retry" label="Ответить заново" onClick=${() => again(message)} />` : null}
    ${onlyWords ? html`${mark(1, 'like', 'Хороший ответ')}${mark(-1, 'dislike', 'Плохой ответ')}` : null}
  </div>`;
}

const again = (message) =>
  attempt(async () => {
    const { assistantMessage } = await api.retryMessage(message.id);
    // Events may already have brought a newer version of the new answer.
    const seen = getState().messages[assistantMessage.id];
    putMessage(seen?.status === 'streaming' && seen.parts.length ? seen : assistantMessage);
  });
