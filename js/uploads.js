/**
 * Files on their way to the server. Every form that takes files has its own
 * list, found by a key, so uploads go on while the person visits another screen.
 * A finished file leaves the list and goes to the form through `onReady`.
 */
import { useEffect, useReducer } from '../vendor/preact-hooks.js';
import { LIMITS } from '../shared/options.js';
import * as api from './api.js';
import { fileKind, preparePhoto } from './media.js';
import { makePreview } from './previews.js';
import { putAssets } from './store.js';
import { toast } from './ui/toast.js';

const PARALLEL = 2;
const lists = new Map();
const waiting = [];
let running = 0;
let lastKey = 0;

/**
 * @typedef {{key:number, kind:'image'|'video', name:string, file:File, preview:string,
 *   state:'waiting'|'preparing'|'uploading'|'failed', progress:number, error:string|null}} UploadItem
 */
class UploadList {
  /** @type {UploadItem[]} */
  items = [];
  listeners = new Set();
  #onReady;

  constructor(onReady) {
    this.#onReady = onReady;
  }

  /** Take files from a picker, the clipboard or a drop; `room` = how many more fit into the form. */
  add(files, { room = Infinity, kinds = ['image', 'video'] } = {}) {
    const refusals = new Set();
    let left = room - this.items.length;
    for (const file of files) {
      const kind = fileKind(file);
      if (!kinds.includes(kind)) refusals.add(kinds.includes('video') ? 'Подходят фото и видео MP4, MOV, WebM.' : 'Сюда можно добавить только фото.');
      else if (kind === 'video' && file.size > LIMITS.uploadVideoMaxBytes) refusals.add('Видео больше 100 МБ не поместится. Сделайте его короче.');
      else if (left <= 0) refusals.add('Больше файлов сюда не поместится.');
      else {
        left -= 1;
        lastKey += 1;
        const item = { key: lastKey, kind, name: file.name, file, preview: URL.createObjectURL(file), progress: 0, state: 'waiting', error: null };
        this.items = [...this.items, item];
        waiting.push({ list: this, key: item.key });
      }
    }
    for (const text of refusals) toast({ text, tone: 'warning' });
    this.#changed();
    pump();
  }

  remove(key) {
    const item = this.items.find((entry) => entry.key === key);
    if (!item) return;
    item.controller?.abort();
    // The page may still be drawing it.
    setTimeout(() => URL.revokeObjectURL(item.preview), 5000);
    this.items = this.items.filter((entry) => entry.key !== key);
    this.#changed();
  }

  retry(key) {
    this.#patch(key, { state: 'waiting', progress: 0, error: null });
    waiting.push({ list: this, key });
    pump();
  }

  clear() {
    for (const { key } of this.items) this.remove(key);
  }

  get busy() {
    return this.items.some((item) => item.state !== 'failed');
  }

  get failed() {
    return this.items.some((item) => item.state === 'failed');
  }

  /** Resolves when nothing is on its way any more; throws when a file could not be sent. */
  async finished() {
    while (this.busy) {
      await new Promise((resolve) => {
        const check = () => {
          if (this.busy) return;
          this.listeners.delete(check);
          resolve();
        };
        this.listeners.add(check);
        check();
      });
    }
    if (this.failed) throw new Error('Не все файлы загрузились. Повторите загрузку или уберите их.');
  }

  async run(key) {
    const item = this.items.find((entry) => entry.key === key);
    if (!item) return;
    const controller = new AbortController();
    this.#patch(key, { state: 'preparing', controller });
    try {
      const { blob, ...size } = item.kind === 'image' ? await preparePhoto(item.file) : { blob: withType(item.file) };
      if (controller.signal.aborted) return;
      this.#patch(key, { state: 'uploading' });
      const onProgress = (progress) => this.#patch(key, { progress });
      const { asset } = await api.uploadAsset(blob, { name: item.name, ...size, signal: controller.signal, onProgress });
      putAssets([asset]);
      makePreview(asset, blob);
      this.remove(key);
      this.#onReady(asset);
    } catch (error) {
      if (!controller.signal.aborted) this.#patch(key, { state: 'failed', error: error.message });
    }
  }

  #patch(key, patch) {
    this.items = this.items.map((item) => (item.key === key ? { ...item, ...patch } : item));
    this.#changed();
  }

  #changed() {
    for (const listener of [...this.listeners]) listener();
  }
}

/** @param {(asset:object) => void} onReady used when the list is created for the first time */
export function uploadList(key, onReady) {
  if (!lists.has(key)) lists.set(key, new UploadList(onReady));
  return lists.get(key);
}

/** Redraw the component when the list changes. */
export function useUploads(list) {
  const [, update] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    list.listeners.add(update);
    update();
    return () => list.listeners.delete(update);
  }, [list]);
  return list;
}

async function pump() {
  if (running >= PARALLEL || waiting.length === 0) return;
  running += 1;
  const { list, key } = waiting.shift();
  pump();
  await list.run(key);
  running -= 1;
  pump();
}

/** Some phones leave the type empty; the server reads the real one from the bytes. */
const withType = (file) => (file.type ? file : new Blob([file], { type: 'video/mp4' }));
