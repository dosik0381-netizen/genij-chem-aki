/**
 * The version without a server: the same functions as public/js/api.js, but
 * everything happens in this browser. The interface does not notice the
 * difference; test/web/build.test.js keeps the two lists of functions in step.
 */
import { LIMITS } from '../shared/options.js';
import { AppError, toAppError } from '../server/errors.js';
import { ideasFor } from '../server/knowledge/ideas.js';
import * as assets from './local/assets.js';
import * as chats from './local/chat.js';
import { connectEvents as listen, publish } from './local/events.js';
import * as jobs from './local/jobs.js';
import * as store from './local/store.js';
import * as teach from './local/teach.js';
import { forgetVoices, savedVoices } from './local/voices.js';

const NAME = 'Гений чем Аки';
const VERSION = 'для телефона';
const CLIENT_ID = 'aki.googleClientId';
const CLIENT_ID_FORMAT = /^[\w-]+\.apps\.googleusercontent\.com$/;
const GOOGLE_SCRIPT = 'https://accounts.google.com/gsi/client?hl=ru';
const PREFS = { instructions: '', selfCheck: false, autoEnhance: false, autoMemory: false, image: {}, video: {} };

export class ApiError extends Error {
  /** @param {{code:string, message:string, status?:number, action?:object|null}} problem */
  constructor({ code, message, status = 0, action = null }) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.action = action;
  }
}

/** Every function of this file goes through here, so the page always gets errors it can show. */
const does = (work) => async (...args) => {
  try {
    await ready();
    return await work(...args);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const problem = toAppError(error);
    if (problem.code !== 'internal') throw new ApiError(problem);
    console.error(problem.cause ?? problem);
    const message = error instanceof AppError ? problem.message : 'Что-то сломалось. Обновите страницу и попробуйте ещё раз.';
    throw new ApiError({ code: 'internal', message, status: 500 });
  }
};
const impossible = does(() => {
  throw new ApiError({ code: 'needs_server', status: 409, message: 'В версии для телефона этого нет.' });
});

let starting = null;
let fileConfig = {};
function ready() {
  starting ??= (async () => {
    [fileConfig] = await Promise.all([readConfig(), store.openStore()]);
    const tabs = await store.livingTabs();
    await jobs.startJobs(tabs);
    await chats.startChats(tabs, () => prefs());
    let timer = 0;
    store.onOutsideChange(() => {
      clearTimeout(timer);
      timer = setTimeout(() => publish('hello', { at: Date.now() }), 400);
    });
  })().catch((error) => {
    starting = null;
    throw error;
  });
  return starting;
}

async function readConfig() {
  try {
    return await (await fetch('config.json', { cache: 'no-cache' })).json();
  } catch {
    return {};
  }
}

export function onSessionProblem() {
  // There is no server that could end the visit.
}

/* Start and sign-in. Signing in only shows a name and a picture: everything is in this browser anyway. */

const typedClientId = () => {
  try {
    return localStorage.getItem(CLIENT_ID) ?? '';
  } catch {
    return '';
  }
};

/** @returns {{clientId:string, fromFile:boolean}} */
export function googleSettings() {
  const inFile = String(fileConfig.googleClientId ?? '').trim();
  return CLIENT_ID_FORMAT.test(inFile) ? { clientId: inFile, fromFile: true } : { clientId: typedClientId(), fromFile: false };
}

export function saveGoogleClientId(text) {
  const clientId = text.trim();
  if (clientId && !CLIENT_ID_FORMAT.test(clientId)) throw new ApiError({ code: 'validation', message: 'Client ID заканчивается на .apps.googleusercontent.com' });
  if (clientId) localStorage.setItem(CLIENT_ID, clientId);
  else localStorage.removeItem(CLIENT_ID);
}

const prefs = () => ({ ...PREFS, ...store.setting('prefs', {}) });

function person() {
  const profile = store.setting('person');
  return profile && { id: 'me', name: profile.name, email: profile.email, picture: profile.picture, google: profile.google, role: 'user', status: 'active', dailyLimitUsd: null, prefs: prefs(), createdAt: profile.createdAt, lastSeenAt: Date.now() };
}

export const boot = does(() => {
  const user = person();
  if (user) keepStorage();
  const { clientId } = googleSettings();
  return {
    ...{ app: { name: NAME, version: VERSION, demo: false, local: true }, engine: 'free', setup: { needed: false, hasOwner: true, missing: [] } },
    ...{ auth: clientId ? { clientId } : null, user, today: null, confirmAboveUsd: 0, brain: { id: 'simple', model: 'simple' } },
  };
});

/** Without this wish the browser may throw the files away when the phone runs out of space. */
const keepStorage = () => navigator.storage?.persist?.().catch(() => {});

/** How much is kept, and whether the browser has promised not to delete it by itself. */
export const storageFacts = does(async () => {
  const [{ usage = 0 } = {}, persisted = false] = await Promise.all([navigator.storage?.estimate?.(), navigator.storage?.persisted?.()]);
  return { usage, persisted, files: store.all('assets').length };
});

export const start = does(async () => {
  if (!store.setting('person')) await store.saveSetting('person', { name: '', email: '', picture: null, google: false, createdAt: Date.now() });
});

/** The card from Google is only read, not checked: it decides nothing here. */
export const signInWithGoogle = does(async ({ credential }) => {
  let card;
  try {
    const middle = credential.split('.')[1].replaceAll('-', '+').replaceAll('_', '/');
    card = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(middle), (letter) => letter.charCodeAt(0))));
  } catch (cause) {
    throw new AppError('auth_invalid', { cause });
  }
  await store.saveSetting('person', {
    ...{ name: String(card.name ?? ''), email: String(card.email ?? ''), google: true, createdAt: Date.now() },
    picture: /^https:\/\/[\w-]+\.googleusercontent\.com\//.test(card.picture) ? card.picture : null,
  });
});

/** Photos and chats stay: they belong to this browser. */
export const signOut = does(() => store.remove('kv', ['person']));
export const signOutEverywhere = signOut;
export const signInDemo = impossible;
export const claimOwner = impossible;
export const getMe = does(() => ({ user: person(), today: null }));

export const patchPrefs = does(async (patch) => {
  const saved = prefs();
  const next = { ...saved, ...patch };
  for (const group of ['image', 'video']) if (patch[group]) next[group] = { ...saved[group], ...patch[group] };
  next.instructions = teach.textField(next.instructions, LIMITS.instructionsMaxChars);
  await store.saveSetting('prefs', next);
  return { user: person() };
});

export const deleteMe = does(async () => {
  await jobs.forgetAllJobs();
  await store.eraseAll();
  await forgetVoices();
  saveGoogleClientId('');
});

/** Loads Google's sign-in script once and returns `google.accounts.id`. */
export function loadGoogleSignIn() {
  if (globalThis.google?.accounts?.id) return Promise.resolve(globalThis.google.accounts.id);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GOOGLE_SCRIPT;
    script.async = true;
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      reject(new ApiError({ code: 'google_script', message: 'Кнопка Google не загрузилась. Проверьте интернет и отключите блокировщик рекламы для этой страницы.' }));
    };
    const timer = setTimeout(fail, 12_000);
    script.onerror = fail;
    script.onload = () => {
      if (!globalThis.google?.accounts?.id) return fail();
      clearTimeout(timer);
      return resolve(globalThis.google.accounts.id);
    };
    document.head.append(script);
  });
}

/* Needs a server or a key; the interface does not offer it */

export const verifySetupCode = impossible;
export const getSetup = impossible;
export const putSetup = impossible;
export const runDiagnostics = impossible;
export const runPaidCheck = impossible;
export const listUsers = impossible;
export const patchUser = impossible;
export const deleteUser = impossible;
export const enhance = impossible;
export const learnStyle = impossible;
export const createCharacter = impossible;
export const patchCharacter = impossible;
export const deleteCharacter = impossible;
export const learnFromRatings = impossible;
export const confirmJob = impossible;
export const getUsage = impossible;

/* Files */

export const uploadAsset = does(async (blob, { name = '', width, height, duration, origin = 'upload', onProgress, signal } = {}) => {
  if (signal?.aborted) throw new ApiError({ code: 'cancelled', message: 'Загрузка остановлена.' });
  if (blob.size > (blob.type.startsWith('video/') ? LIMITS.uploadVideoMaxBytes : LIMITS.uploadImageMaxBytes)) throw new AppError('too_large');
  const title = name.replace(/\.[a-z0-9]{2,5}$/i, '').slice(0, 120);
  const record = await assets.create({ blob, origin, title, width, height, duration });
  onProgress?.(1);
  return { asset: assets.toAsset(record) };
});

export const listAssets = does((query) => assets.list(query));
export const getAsset = does((id) => ({ asset: assets.toAsset(assets.find(id)) }));
export const patchAsset = does(async (id, patch) => ({ asset: await assets.update(id, patch) }));
export const deleteAsset = does((id) => assets.remove(id));
export const putThumb = does(async (id, blob, facts = {}) => ({ asset: await assets.saveThumb(id, blob, facts) }));
export const downloadUrl = (asset) => asset.url;
export const fetchFile = does((asset) => {
  const file = assets.fileOf(asset.id);
  if (!file) throw new AppError('asset_missing');
  return file;
});

/* Generation */

export const createJob = does(async (request) => ({ job: jobs.toJob(await jobs.create(request)) }));
export const listJobs = does((query) => ({ items: jobs.list(query) }));
export const getJob = does((id) => ({ job: jobs.toJob(jobs.find(id)) }));
export const cancelJob = does((id) => ({ job: jobs.toJob(jobs.cancel(id)) }));
export const retryJob = does((id) => ({ job: jobs.toJob(jobs.retry(id)) }));

/** Ids of the voices for stories that are already on this phone. */
export const listVoices = does(async () => ({ saved: await savedVoices() }));

/* Chat */

export const listChats = does(() => ({ items: chats.listChats() }));
export const patchChat = does((id, { title }) => ({ chat: chats.rename(id, title) }));
export const deleteChat = does((id) => chats.removeChat(id));
export const listMessages = does((chatId, query) => chats.messages(chatId, query));
export const sendMessage = does((request) => chats.send(request));
export const stopMessage = does((id) => ({ message: chats.stop(id) }));
export const retryMessage = does((id) => ({ assistantMessage: chats.again(id) }));
export const rateMessage = does((id, rating) => ({ message: chats.rate(id, rating) }));
export const listIdeas = does(() => ({ items: ideasFor('free') }));

/* Teaching */

export const listStyles = does(() => ({ items: teach.listStyles() }));
export const createStyle = does(async (request) => ({ style: await teach.createStyle(request) }));
export const patchStyle = does(async (id, patch) => ({ style: await teach.patchStyle(id, patch) }));
export const deleteStyle = does((id) => teach.deleteStyle(id));
export const listCharacters = does(() => ({ items: [] }));
export const listMemories = does(() => ({ items: teach.listNotes(), ratings: { total: 0, sinceLastLearn: 0 } }));
export const createMemory = does(async (request) => ({ memory: await teach.remember(request, 'user') }));
export const patchMemory = does(async (id, patch) => ({ memory: await teach.patchNote(id, patch) }));
export const deleteMemory = does((id) => teach.deleteNote(id));

/* Events, delivered inside the page */

export const connectEvents = listen;
