/** Photos and clips in this browser. The page sees them through `blob:` addresses. */
import { AppError } from '../../server/errors.js';
import { sniffBlob } from '../platform/sniff.js';
import { publish } from './events.js';
import * as store from './store.js';

const urls = new Map(); // asset id -> {file, thumb}
let lastTime = 0;

function address(kind, id) {
  const saved = store.get(kind, id);
  return saved && URL.createObjectURL(saved.blob);
}

/** The same shape as the server sends. */
export function toAsset(record) {
  const known = urls.get(record.id) ?? {};
  known.file ??= address('files', record.id);
  known.thumb ??= address('thumbs', record.id);
  urls.set(record.id, known);
  return { ...record, url: known.file ?? '', thumbUrl: known.thumb ?? null, canEditVideo: false, canExtendVideo: false, costUsd: 0 };
}

export const fileOf = (id) => store.get('files', id)?.blob ?? null;

export function find(id) {
  const record = store.get('assets', id);
  if (!record) throw new AppError('asset_missing');
  return record;
}

export async function create({ blob, origin, title = '', prompt = '', promptFinal = null, model = '', params = {}, jobId = null, parentId = null, width = null, height = null, duration = null }) {
  const mime = await sniffBlob(blob);
  if (!mime) throw new AppError('unsupported_media');
  // Pages of the gallery are counted by time, so two files never share it.
  lastTime = Math.max(Date.now(), lastTime + 1);
  const record = {
    ...{ id: store.newId('ast'), kind: mime.split('/')[0], origin, mime, width, height, duration, bytes: blob.size, title, prompt, promptFinal, model, params },
    ...{ jobId, parentId, favorite: false, rating: 0, ratingNote: '', createdAt: lastTime },
  };
  try {
    await store.write([['assets', record], ['files', { id: record.id, blob: blob.type === mime ? blob : new Blob([blob], { type: mime }) }]]);
  } catch (error) {
    // Not saved, so it must not look saved until the next visit.
    await store.write([['assets', record, null], ['files', record, null]]).catch(() => {});
    throw error;
  }
  if (origin !== 'mask') publish('asset.created', { asset: toAsset(record) });
  return record;
}

export const byJob = (jobId) => store.all('assets').filter((record) => record.jobId === jobId).sort((a, b) => a.createdAt - b.createdAt);

export function list({ kind, origin, favorite, q, before, limit = 40 } = {}) {
  const needle = q?.trim().toLocaleLowerCase('ru');
  const fits = (record) =>
    record.origin !== 'mask' &&
    (!kind || record.kind === kind) &&
    (!origin || record.origin === origin) &&
    (!favorite || record.favorite) &&
    (!before || record.createdAt < before) &&
    (!needle || `${record.title}\n${record.prompt}\n${record.promptFinal ?? ''}`.toLocaleLowerCase('ru').includes(needle));
  const found = store.all('assets').filter(fits).sort((a, b) => b.createdAt - a.createdAt);
  const page = found.slice(0, limit);
  return { items: page.map(toAsset), nextBefore: found.length > limit ? page.at(-1).createdAt : null };
}

function changed(record) {
  const asset = toAsset(record);
  publish('asset.updated', { asset });
  return asset;
}

export async function update(id, { title, favorite, rating, ratingNote }) {
  const patch = Object.fromEntries(Object.entries({ title, favorite, rating, ratingNote }).filter(([, value]) => value !== undefined));
  const next = { ...find(id), ...patch };
  await store.write([['assets', next]]);
  return changed(next);
}

export async function saveThumb(id, thumb, { width, height, duration }) {
  const record = find(id);
  const next = { ...record, width: record.width ?? width ?? null, height: record.height ?? height ?? null, duration: record.duration ?? duration ?? null };
  await store.write([['assets', next], ['thumbs', { id, blob: thumb }]]);
  return changed(next);
}

export async function remove(id) {
  find(id);
  await store.write([['assets', { id }, null], ['files', { id }, null], ['thumbs', { id }, null]]);
  for (const url of Object.values(urls.get(id) ?? {})) if (url) URL.revokeObjectURL(url);
  urls.delete(id);
  publish('asset.deleted', { id });
}
