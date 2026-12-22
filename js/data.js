/** Loading from the server into the store. Errors go to the caller. */
import { useCallback, useEffect, useRef, useState } from '../vendor/preact-hooks.js';
import * as api from './api.js';
import { dropAsset, getState, patchThread, putAssets, putJobs, putMessages, setState, useStore } from './store.js';

const PAGE = 40;
const THREAD_PAGE = 30;
const inFlight = new Map();

/** Two components that need the same thing at the same moment share one request. */
function once(key, load) {
  if (!inFlight.has(key)) inFlight.set(key, load().finally(() => inFlight.delete(key)));
  return inFlight.get(key);
}

/**
 * Run a loader when the screen opens, when `deps` change, and again after every
 * reconnection. What is already in the store stays visible meanwhile.
 * @param {() => Promise<unknown>} load
 */
export function useLoad(load, deps = []) {
  const epoch = useStore((s) => s.epoch);
  const [state, setLocal] = useState({ loading: true, error: null });
  const latest = useRef(load);
  latest.current = load;
  const run = useRef(0);
  const reload = useCallback(async () => {
    run.current += 1;
    const mine = run.current;
    setLocal({ loading: true, error: null });
    const error = await latest.current().then(
      () => null,
      (problem) => problem,
    );
    if (mine === run.current) setLocal({ loading: false, error });
  }, []);
  useEffect(() => {
    reload();
    return () => {
      run.current += 1;
    };
  }, [epoch, ...deps]);
  return { ...state, reload };
}

export const loadChats = () =>
  once('chats', async () => {
    const { items } = await api.listChats();
    setState({ chats: items });
  });

export const loadIdeas = () =>
  once('ideas', async () => {
    if (getState().ideas) return;
    const { items } = await api.listIdeas();
    setState({ ideas: items });
  });

/**
 * The latest page of a chat; `older` adds the page before the first loaded message.
 * `beforeChange` runs right before the new messages appear.
 */
export function loadThread(chatId, { older = false, beforeChange = () => {} } = {}) {
  return once(`thread:${chatId}:${older}`, async () => {
    const before = older ? getState().threads[chatId]?.ids[0] : undefined;
    const page = await api.listMessages(chatId, { before, limit: THREAD_PAGE });
    beforeChange();
    putAssets(page.assets);
    putJobs(page.jobs);
    putMessages(page.items);
    const ids = page.items.map((message) => message.id);
    const known = getState().threads[chatId]?.ids ?? [];
    if (older) {
      patchThread(chatId, { ids: [...ids, ...known], hasMore: page.hasMore });
      return;
    }
    // After a reconnection keep the older pages the person has already opened,
    // and the messages that arrived while this page was on its way.
    const start = known.indexOf(ids[0]);
    const end = known.indexOf(ids.at(-1));
    const newer = end >= 0 ? known.slice(end + 1) : [];
    if (start > 0) patchThread(chatId, { ids: [...known.slice(0, start), ...ids, ...newer] });
    else patchThread(chatId, { ids: [...ids, ...newer], hasMore: page.hasMore });
  });
}

/** Jobs started outside of chats, newest first. */
export const loadStudioJobs = () =>
  once('studio-jobs', async () => {
    const { items } = await api.listJobs({ limit: 60 });
    putJobs(items);
    setState({ studioJobs: items.filter((job) => !job.chatId).map((job) => job.id) });
  });

export const loadJob = (id) =>
  once(`job:${id}`, async () => {
    const { job } = await api.getJob(id);
    putJobs([job]);
    return job;
  });

/* Gallery */

const FILTERS = {
  all: {},
  image: { kind: 'image' },
  video: { kind: 'video' },
  favorite: { favorite: '1' },
  upload: { origin: 'upload' },
};

export async function loadGallery({ filter = 'all', q = '', more = false } = {}) {
  const current = getState().gallery;
  if (more && (!current?.nextBefore || current.loading)) return;
  const same = current && current.filter === filter && current.q === q;
  const started = { ...(same ? current : { filter, q, ids: null, nextBefore: null }), loading: true };
  setState({ gallery: started });
  try {
    const { items, nextBefore } = await api.listAssets({
      ...FILTERS[filter],
      q: q || undefined,
      before: more ? current.nextBefore : undefined,
      limit: PAGE,
    });
    putAssets(items);
    setState((s) => {
      // The person may have changed the filter while this page was on its way.
      if (s.gallery.filter !== filter || s.gallery.q !== q) return null;
      const ids = items.map((asset) => asset.id).filter((id) => !s.gone[id]);
      return { gallery: { filter, q, ids: more ? [...new Set([...s.gallery.ids, ...ids])] : ids, nextBefore, loading: false } };
    });
  } catch (error) {
    setState((s) => (s.gallery.filter === filter && s.gallery.q === q ? { gallery: { ...s.gallery, loading: false } } : null));
    throw error;
  }
}

/** Does a new file belong to the open gallery page? */
export function fitsGallery({ filter, q }, asset) {
  if (q) return false;
  return {
    all: true,
    image: asset.kind === 'image',
    video: asset.kind === 'video',
    favorite: asset.favorite,
    upload: asset.origin === 'upload',
  }[filter];
}

/** Pages of files for a picker; the gallery screen keeps its own list in the store. */
export function useAssetPages(filter) {
  const gone = useStore((s) => s.gone);
  const [pages, setPages] = useState({ ids: null, nextBefore: null, loading: true, error: null });
  const run = useRef(0);
  const load = async ({ more = false } = {}) => {
    run.current += 1;
    const mine = run.current;
    const before = more ? pages.nextBefore : undefined;
    setPages((old) => ({ ...(more ? old : { ids: null, nextBefore: null }), loading: true, error: null }));
    try {
      const { items, nextBefore } = await api.listAssets({ ...FILTERS[filter], before, limit: PAGE });
      putAssets(items);
      if (mine !== run.current) return;
      const ids = items.map((asset) => asset.id);
      setPages((old) => ({ ids: more ? [...new Set([...old.ids, ...ids])] : ids, nextBefore, loading: false, error: null }));
    } catch (error) {
      if (mine === run.current) setPages((old) => ({ ...old, loading: false, error }));
    }
  };
  useEffect(() => {
    load();
    return () => {
      run.current += 1;
    };
  }, [filter]);
  return { ...pages, ids: pages.ids && pages.ids.filter((id) => !gone[id]), load };
}

export const loadAsset = (id) =>
  once(`asset:${id}`, async () => {
    try {
      const { asset } = await api.getAsset(id);
      putAssets([asset]);
    } catch (error) {
      if (error.status !== 404) throw error;
      dropAsset(id);
    }
  });

/** Calls `onNear` when the element comes close to the visible area: the next page is loaded in advance. */
export function useNearEnd(ref, onNear, active) {
  const latest = useRef(onNear);
  latest.current = onNear;
  useEffect(() => {
    if (!active || !ref.current) return undefined;
    const root = ref.current.closest('[data-scroll]');
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && latest.current(), { root, rootMargin: '600px' });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [active]);
}

/** A file by id: loads it when another screen has not done so yet. */
export function useAsset(id) {
  const asset = useStore((s) => (id ? s.assets[id] : undefined));
  const gone = useStore((s) => Boolean(id && s.gone[id]));
  useEffect(() => {
    if (id && !asset && !gone) loadAsset(id).catch(() => {});
  }, [id, Boolean(asset), gone]);
  return { asset, gone };
}

/** Several files at once, in the given order; deleted ones are left out. */
export function useAssets(ids) {
  const assets = useStore((s) => s.assets);
  const gone = useStore((s) => s.gone);
  useEffect(() => {
    for (const id of ids) if (!assets[id] && !gone[id]) loadAsset(id).catch(() => {});
  }, [ids.join()]);
  return ids.map((id) => assets[id]).filter(Boolean);
}

/* Teaching */

export const loadStyles = () => once('styles', async () => setState({ styles: (await api.listStyles()).items }));
export const loadCharacters = () => once('characters', async () => setState({ characters: (await api.listCharacters()).items }));
export const loadMemories = () =>
  once('memories', async () => {
    const { items, ratings } = await api.listMemories();
    setState({ memories: items, ratings });
  });
