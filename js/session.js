/** Who is here: loading the start data, signing in and out. */
import * as api from './api.js';
import { forgetDrafts } from './drafts.js';
import { clearPersonal, readText, writeText } from './storage.js';
import { getState, resetData, setState } from './store.js';
import { forgetStudioForms } from './studio-form.js';
import { startSync, stopSync } from './sync.js';
import { toast } from './ui/toast.js';

const SETUP_CODE = 'kadr.setupCode';
const CODE_FORMAT = /^KOD-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const FRESH_MS = 2000;
let loadedAt = 0;

export function startSession() {
  api.onSessionProblem((code) => {
    if (code === 'unauthorized') signedOut('Нужно войти ещё раз. После входа вы вернётесь на то же место.');
    else if (code === 'blocked') signedOut('Владелец закрыл доступ для этого аккаунта.');
    else refreshBoot().catch(() => {});
  });
  return loadBoot();
}

/** First load of the page; a failure shows a full-page message with a repeat button. */
export async function loadBoot() {
  setState({ phase: 'loading', bootError: null });
  try {
    await refreshBoot();
  } catch (error) {
    setState({ phase: 'error', bootError: error });
  }
}

/** Ask the server again who is here; also brings a fresh one-time code for Google. */
export async function refreshBoot() {
  const boot = await api.boot();
  loadedAt = Date.now();
  if (boot.user) forgetOthers(boot.user);
  setState({ phase: 'ready', boot, user: boot.user, today: boot.today });
  // People who wait for access listen too: their page opens as soon as the owner lets them in.
  if (boot.user) startSync({ onHello: greeted, onRevoked: () => signedOut('Вы вышли из аккаунта.') });
  else stopSync();
  return boot;
}

/** The stream is open again, or the access has changed. Right after a load there is nothing new to ask. */
function greeted() {
  if (Date.now() - loadedAt > FRESH_MS) refreshBoot().catch(() => {});
}

/** The session is over: show the sign-in screen but keep the address and the drafts. */
async function signedOut(text) {
  if (!getState().user) return;
  stopSync();
  resetData();
  toast({ text, key: 'session' });
  await loadBoot();
}

export async function signOut({ everywhere = false } = {}) {
  await (everywhere ? api.signOutEverywhere() : api.signOut());
  leave();
}

/** After sign-out or removal of the account nothing of the person stays in this browser. */
export function leave() {
  globalThis.google?.accounts?.id?.disableAutoSelect();
  stopSync();
  forgetPerson();
  resetData();
  return loadBoot();
}

/** Drafts of one person must not appear for another one in the same browser. */
function forgetOthers(user) {
  const previous = readText('person');
  if (previous && previous !== user.id) forgetPerson();
  writeText('person', user.id);
}

function forgetPerson() {
  clearPersonal();
  forgetDrafts();
  forgetStudioForms();
}

/* The setup code lives only in this tab */

export function savedSetupCode() {
  try {
    return sessionStorage.getItem(SETUP_CODE) ?? '';
  } catch {
    return '';
  }
}

export function saveSetupCode(code) {
  try {
    if (code) sessionStorage.setItem(SETUP_CODE, code);
    else sessionStorage.removeItem(SETUP_CODE);
  } catch {
    // The code will have to be typed again after a reload.
  }
}

/** Accept what people really type: small letters, spaces, missing dashes. */
export function tidySetupCode(text) {
  const plain = text
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/^KOD/, '')
    .slice(0, 8);
  if (!plain) return text.toUpperCase().slice(0, 5);
  return `KOD-${plain.slice(0, 4)}${plain.length > 4 ? `-${plain.slice(4)}` : ''}`;
}

export const isSetupCode = (code) => CODE_FORMAT.test(code);
