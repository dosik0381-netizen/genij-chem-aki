/**
 * One store for everything that comes from the server. Screens read it with
 * `useStore(selector)`; sync.js and actions.js change it. Objects are replaced,
 * never edited in place, so a changed reference means changed data.
 */
import { useLayoutEffect, useReducer, useRef } from '../vendor/preact-hooks.js';

const EMPTY = {
  phase: 'loading', // loading | ready | error
  bootError: null,
  boot: null,
  user: null,
  today: null,
  connection: 'connecting', // connecting | open | lost
  clockSkew: 0, // server clock minus the clock of this device, ms
  epoch: 0, // grows after every `hello`: screens refetch what they show

  chats: null, // Chat[] newest first
  threads: {}, // chatId -> {ids, hasMore, loading, error}
  messages: {},
  activity: {}, // messageId -> what the assistant is doing
  ideas: null,

  jobs: {},
  studioJobs: null, // ids of jobs started outside of chats, newest first

  assets: {},
  gone: {}, // ids of deleted files
  gallery: null, // {filter, q, ids, nextBefore, loading, error}

  styles: null,
  characters: null,
  memories: null,
  ratings: null,

  viewer: null, // {ids, id, place}: files open on the full screen
  modal: null, // {kind:'style'|'character', …}: a form opened from any screen
};

let state = { ...EMPTY };
const listeners = new Set();

export const getState = () => state;

/** @param {object | ((state:object) => object | null | undefined)} patch */
export function setState(patch) {
  const next = typeof patch === 'function' ? patch(state) : patch;
  if (!next) return;
  state = { ...state, ...next };
  for (const listener of [...listeners]) listener();
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Forget the data of the previous person after sign-out. */
export function resetData() {
  const { phase, boot, connection, clockSkew, epoch } = state;
  setState({ ...EMPTY, phase, boot, connection, clockSkew, epoch });
}

export function useStore(select) {
  const [, update] = useReducer((n) => n + 1, 0);
  const latest = useRef(null);
  const value = select(state);
  latest.current = { select, value };
  useLayoutEffect(() => {
    const check = () => {
      if (!Object.is(latest.current.select(state), latest.current.value)) update();
    };
    check(); // the store may have changed between render and subscription
    return subscribe(check);
  }, []);
  return value;
}

/* Files */

export function putAssets(items) {
  const fresh = items.filter((asset) => asset && !state.gone[asset.id]);
  if (fresh.length === 0) return;
  setState((s) => ({ assets: { ...s.assets, ...byId(fresh) } }));
}

export function dropAsset(id) {
  setState((s) => {
    const { [id]: _removed, ...assets } = s.assets;
    const gallery = s.gallery && s.gallery.ids.includes(id) ? { ...s.gallery, ids: s.gallery.ids.filter((x) => x !== id) } : s.gallery;
    return { assets, gallery, gone: { ...s.gone, [id]: true } };
  });
}

/* Jobs */

export function putJobs(items) {
  if (items.length === 0) return;
  putAssets(items.flatMap((job) => job.assets));
  setState((s) => ({ jobs: { ...s.jobs, ...byId(items) } }));
}

/* Chats */

export function putChat(chat) {
  setState((s) => ({
    chats: s.chats && [chat, ...s.chats.filter((item) => item.id !== chat.id)].sort((a, b) => b.updatedAt - a.updatedAt),
  }));
}

export function dropChat(id) {
  setState((s) => {
    const { [id]: _removed, ...threads } = s.threads;
    return { chats: s.chats && s.chats.filter((chat) => chat.id !== id), threads };
  });
}

/** Add or replace a message and keep it in its thread if the thread is open. */
export function putMessage(message) {
  setState((s) => {
    const thread = s.threads[message.chatId];
    const threads =
      thread && !thread.ids.includes(message.id)
        ? { ...s.threads, [message.chatId]: { ...thread, ids: [...thread.ids, message.id] } }
        : s.threads;
    return { messages: { ...s.messages, [message.id]: message }, threads };
  });
}

/**
 * A page of messages from the server. While an answer is being written, the
 * text that has already arrived through events can be longer than the saved one.
 */
export function putMessages(items) {
  setState((s) => ({ messages: { ...s.messages, ...byId(items.map((next) => keepLongerText(s.messages[next.id], next))) } }));
}

export function patchThread(chatId, patch) {
  setState((s) => ({
    threads: { ...s.threads, [chatId]: { ids: [], hasMore: false, loading: false, error: null, ...s.threads[chatId], ...patch } },
  }));
}

/** Append streamed text to the text part number `index`. */
export function appendText(messageId, index, text) {
  setState((s) => {
    const message = s.messages[messageId];
    if (!message) return null;
    const parts = [...message.parts];
    const part = parts[index];
    parts[index] = part?.type === 'text' ? { ...part, text: part.text + text } : { type: 'text', text };
    return { messages: { ...s.messages, [messageId]: { ...message, parts } } };
  });
}

function keepLongerText(previous, next) {
  if (previous?.status !== 'streaming' || next.status !== 'streaming') return next;
  const parts = next.parts.map((part, i) => {
    const old = previous.parts[i];
    return part.type === 'text' && old?.type === 'text' && old.text.startsWith(part.text) ? old : part;
  });
  return { ...next, parts: [...parts, ...previous.parts.slice(parts.length)] };
}

function byId(items) {
  return Object.fromEntries(items.map((item) => [item.id, item]));
}
