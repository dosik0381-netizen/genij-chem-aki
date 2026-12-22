/**
 * Everything the person has, kept in IndexedDB of this browser. Records are
 * also held in memory, so reading is instant; every change is written at once.
 * Other tabs of the same site hear about changes and refresh.
 */
import { AppError } from '../../server/errors.js';

const NAME = 'aki';
/** `files` and `thumbs` hold {id, blob}, written once and never changed; the other stores hold plain records. */
const STORES = ['kv', 'chats', 'messages', 'jobs', 'assets', 'files', 'thumbs', 'styles', 'memories'];

export const tabId = crypto.randomUUID();
export const newId = (prefix) => `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 24)}`;

const memory = Object.fromEntries(STORES.map((name) => [name, new Map()]));
const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('aki') : null;
const changeListeners = new Set();
let db = null;
let opening = null;

/** Runs when another tab has changed something. */
export const onOutsideChange = (listener) => changeListeners.add(listener);

export function openStore() {
  opening ??= load().catch((cause) => {
    opening = null;
    throw new AppError('internal', { cause, message: 'Браузер не разрешает этому сайту хранить файлы. Откройте его в обычной вкладке, не в частной, и проверьте, что на телефоне есть свободное место.' });
  });
  return opening;
}

async function load() {
  const request = indexedDB.open(NAME, 1);
  request.onupgradeneeded = () => {
    for (const name of STORES) request.result.createObjectStore(name, { keyPath: 'id' });
  };
  db = await result(request);
  db.onversionchange = () => db.close();
  const reading = db.transaction(STORES);
  const read = async (name) => {
    for (const record of await result(reading.objectStore(name).getAll())) memory[name].set(record.id, record);
  };
  await Promise.all(STORES.map(read));
  channel?.addEventListener('message', ({ data }) => {
    for (const { store, id, record } of data) {
      if (record) memory[store].set(id, record);
      else memory[store].delete(id);
    }
    for (const listener of changeListeners) listener();
  });
}

const result = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('blocked'));
  });

export const get = (store, id) => memory[store].get(id);
export const all = (store) => [...memory[store].values()];

/**
 * Saves records of several stores together: `write([['assets', record], ['files', {id}, null]])`. `null` deletes.
 * What could not be saved is taken back from memory too, so nothing looks saved until the next visit.
 */
export async function write(changes, { keep = false } = {}) {
  const list = changes.map(([store, record, value = record]) => ({ store, id: record.id, record: value, before: memory[store].get(record.id) }));
  for (const { store, id, record } of list) {
    if (record) memory[store].set(id, record);
    else memory[store].delete(id);
  }
  try {
    const transaction = db.transaction([...new Set(list.map(({ store }) => store))], 'readwrite');
    for (const { store, id, record } of list) {
      if (record) transaction.objectStore(store).put(record);
      else transaction.objectStore(store).delete(id);
    }
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      // Not `onerror`: the reason, for example a full phone, is known only when the transaction is over.
      transaction.onabort = () => reject(transaction.error);
    });
  } catch (cause) {
    if (!keep) for (const item of list) takeBack(item);
    const full = cause?.name === 'QuotaExceededError';
    throw new AppError('internal', { cause, message: full ? 'В браузере закончилось место. Скачайте нужное и удалите лишнее из галереи.' : 'Браузер не смог сохранить данные. Обновите страницу и попробуйте ещё раз.' });
  }
  channel?.postMessage(list.map(({ store, id, record }) => ({ store, id, record })));
}

function takeBack({ store, id, record, before }) {
  if (memory[store].get(id) !== (record ?? undefined)) return; // changed again meanwhile
  if (before) memory[store].set(id, before);
  else memory[store].delete(id);
}

/** Replace some fields of a record. A record that was deleted meanwhile stays deleted. */
export function change(store, id, patch) {
  const record = memory[store].get(id);
  if (!record) return null;
  const next = { ...record, ...patch };
  // Small progress records may fail to be saved without harm: the page still shows them.
  write([[store, next]], { keep: true }).catch((error) => console.warn(error));
  return next;
}

export const remove = (store, ids) => (ids.length ? write(ids.map((id) => [store, { id }, null])) : Promise.resolve());

/** One value by its name. */
export const setting = (id, fallback = null) => memory.kv.get(id)?.value ?? fallback;
export const saveSetting = (id, value) => write([['kv', { id, value }]]);

export async function eraseAll() {
  const everything = STORES.flatMap((store) => all(store).map(({ id }) => [store, { id }, null]));
  if (everything.length) await write(everything);
}

/* Work belongs to the tab that started it: a lock lives exactly as long as its tab. */

const lockOf = (tab) => `aki-tab-${tab}`;

export async function livingTabs() {
  if (!navigator.locks) return new Set([tabId]);
  await new Promise((resolve) => {
    navigator.locks.request(lockOf(tabId), () => (resolve(), new Promise(() => {})));
  });
  const { held } = await navigator.locks.query();
  return new Set(held.map(({ name }) => name.replace('aki-tab-', '')));
}
