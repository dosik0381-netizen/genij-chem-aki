/**
 * Small previews for files that do not have one yet. The browser makes them in
 * the background, two at a time and once per file, and the server keeps them.
 */
import * as api from './api.js';
import { photoPreview, videoPreview } from './media.js';
import { getState, putAssets, subscribe } from './store.js';

const PARALLEL = 2;
const tried = new Set();
const queue = [];
let running = 0;
let seen = null;

/** Watch the store for files without a preview. */
export function startPreviews() {
  subscribe(() => {
    const { assets } = getState();
    if (assets === seen) return;
    seen = assets;
    for (const asset of Object.values(assets)) if (!asset.thumbUrl && asset.origin !== 'mask') makePreview(asset);
  });
}

/** `file` is the local copy, when there is one: it saves a download. */
export function makePreview(asset, file = null) {
  if (tried.has(asset.id)) return;
  tried.add(asset.id);
  queue.push({ asset, file });
  next();
}

async function next() {
  if (running >= PARALLEL || queue.length === 0) return;
  running += 1;
  const { asset, file } = queue.shift();
  try {
    await quietMoment();
    if (!isHere(asset)) return;
    const { blob, ...facts } = await (asset.kind === 'video' ? videoPreview : photoPreview)(file ?? asset.url);
    if (!blob || !isHere(asset)) return;
    const saved = await api.putThumb(asset.id, blob, facts);
    putAssets([saved.asset]);
  } catch {
    // A missing preview is not a problem worth a message: the full file is shown instead.
  } finally {
    running -= 1;
    next();
  }
}

const isHere = ({ id }) => Boolean(getState().user) && !getState().gone[id];

function quietMoment() {
  return new Promise((resolve) => {
    if ('requestIdleCallback' in window) requestIdleCallback(resolve, { timeout: 1500 });
    else setTimeout(resolve, 200);
  });
}
