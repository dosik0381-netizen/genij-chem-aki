/** Live events from the server -> the store, and messages about finished work. */
import * as api from './api.js';
import { fitsGallery, loadMemories } from './data.js';
import { forgetDraft } from './drafts.js';
import { announceJob } from './notify.js';
import { currentRoute, go } from './router.js';
import { appendText, dropAsset, dropChat, getState, putAssets, putChat, putJobs, putMessage, setState } from './store.js';
import { toast } from './ui/toast.js';

const TEXT_PAUSE_MS = 40;
const ASLEEP_MS = 20_000;

let stream = null;
let hiddenAt = 0;

/** @param {{onHello:() => void, onRevoked:() => void}} options */
export function startSync({ onHello, onRevoked }) {
  if (stream) return;
  setState({ connection: 'connecting' });
  stream = api.connectEvents({
    onState: (connection) => setState({ connection }),
    onEvent: (name, data) => {
      if (name === 'session.revoked') return onRevoked();
      handle(name, data);
      return name === 'hello' && onHello();
    },
  });
}

export function stopSync() {
  stream?.close();
  stream = null;
}

export const retryConnection = () => stream?.retry();

window.addEventListener('online', retryConnection);
window.addEventListener('offline', () => stream && setState({ connection: 'lost' }));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  // Phones cut the connection of a sleeping tab without telling the page.
  else if (hiddenAt && Date.now() - hiddenAt > ASLEEP_MS) retryConnection();
});

const handlers = {
  hello: ({ at }) => setState((s) => ({ epoch: s.epoch + 1, clockSkew: at - Date.now() })),
  'chat.updated': ({ chat }) => putChat(chat),
  'chat.deleted': ({ id }) => chatDeleted(id),
  'message.updated': ({ message }) => {
    putMessage(message);
    if (message.status !== 'streaming') setActivity(message.id, null);
  },
  'message.status': ({ messageId, label }) => setActivity(messageId, label),
  'job.updated': ({ job }) => jobUpdated(job),
  'asset.created': ({ asset }) => {
    putAssets([asset]);
    addToGallery(asset);
  },
  'asset.updated': ({ asset }) => putAssets([asset]),
  'asset.deleted': ({ id }) => dropAsset(id),
  'style.updated': ({ style }) => learned('styles', style, 'Стиль'),
  'character.updated': ({ character }) => learned('characters', character, 'Герой'),
  'memories.changed': () => getState().memories && loadMemories().catch(() => {}),
  'usage.updated': ({ today }) => setState({ today }),
};

/* Streamed text comes in tiny pieces: collect them and draw a few times a second. */
let pieces = [];
let timer = 0;

function handle(name, data) {
  if (name === 'message.delta') {
    const last = pieces.at(-1);
    if (last?.messageId === data.messageId && last.index === data.index) last.text += data.text;
    else pieces.push({ ...data });
    timer ||= setTimeout(flushText, TEXT_PAUSE_MS);
    return;
  }
  flushText(); // keep the order of events
  handlers[name]?.(data);
}

function flushText() {
  clearTimeout(timer);
  timer = 0;
  const ready = pieces;
  pieces = [];
  for (const { messageId, index, text } of ready) appendText(messageId, index, text);
}

function setActivity(messageId, label) {
  setState((s) => {
    if ((s.activity[messageId] ?? null) === label) return null;
    const { [messageId]: _old, ...activity } = s.activity;
    return { activity: label ? { ...activity, [messageId]: label } : activity };
  });
}

/** Also called right after the person deletes a chat here, before the event arrives. */
export function chatDeleted(id) {
  dropChat(id);
  forgetDraft(id);
  const route = currentRoute();
  if (route.screen === 'chat' && route.id === id) go('/chat', { replace: true });
}

const isActive = (job) => ['queued', 'running'].includes(job?.status);

function jobUpdated(job) {
  const before = getState().jobs[job.id];
  putJobs([job]);
  if (!job.chatId) {
    setState((s) => (s.studioJobs && !s.studioJobs.includes(job.id) ? { studioJobs: [job.id, ...s.studioJobs] } : null));
  }
  const finished = ['succeeded', 'failed'].includes(job.status);
  const news = before ? isActive(before) : Date.now() - (job.finishedAt ?? 0) < 10_000;
  if (finished && news) announceJob(job);
}

function addToGallery(asset) {
  setState((s) => {
    const { gallery } = s;
    if (!gallery?.ids || gallery.ids.includes(asset.id) || !fitsGallery(gallery, asset)) return null;
    return { gallery: { ...gallery, ids: [asset.id, ...gallery.ids] } };
  });
}

function learned(list, item, word) {
  const items = getState()[list];
  const before = items?.find((entry) => entry.id === item.id);
  if (items) {
    setState({ [list]: before ? items.map((entry) => (entry.id === item.id ? { ...entry, ...item } : entry)) : withNew(items, item) });
  }
  if (before?.status !== 'learning' || item.status === 'learning') return;
  if (item.status === 'ready') toast({ text: `${word} «${item.name}» готов`, tone: 'good' });
  else toast({ text: item.error?.message ?? 'Не получилось изучить примеры.', tone: 'danger' });
}

/** Built-in styles stay first, a new one opens the list of own ones. */
function withNew(items, item) {
  const at = items.findIndex((entry) => !entry.builtin);
  return at < 0 ? [...items, item] : [...items.slice(0, at), item, ...items.slice(at)];
}
