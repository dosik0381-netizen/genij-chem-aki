/**
 * What the person has typed and chosen but not sent yet. A draft per chat lives
 * in localStorage, so a closed tab or a lost connection does not lose the text.
 */
import { useEffect, useReducer } from '../vendor/preact-hooks.js';
import { LIMITS } from '../shared/options.js';
import { readJson, writeJson } from './storage.js';
import { uploadList } from './uploads.js';

const NEW_CHAT = 'new';
const EMPTY = { text: '', mode: 'auto', params: {}, styleId: null, characterIds: [], assetIds: [] };

const drafts = new Map();
const listeners = new Set();
const unsaved = new Set();
let timer = 0;

/** `null` is the draft of a chat that does not exist yet. */
const keyOf = (chatId) => chatId ?? NEW_CHAT;

export function getDraft(chatId) {
  const key = keyOf(chatId);
  if (!drafts.has(key)) drafts.set(key, { ...EMPTY, ...readJson(`draft.${key}`) });
  return drafts.get(key);
}

export function patchDraft(chatId, patch) {
  const key = keyOf(chatId);
  drafts.set(key, { ...getDraft(chatId), ...patch });
  unsaved.add(key);
  clearTimeout(timer);
  timer = setTimeout(save, 300);
  for (const listener of [...listeners]) listener();
}

/** Attach files that are already on the server. */
export function attachToDraft(chatId, assets) {
  const { assetIds } = getDraft(chatId);
  const ids = [...new Set([...assetIds, ...assets.map((asset) => asset.id)])];
  patchDraft(chatId, { assetIds: ids.slice(0, LIMITS.attachmentsMax) });
}

/** Files that are still being uploaded for the message in this chat. */
export const draftUploads = (chatId) => uploadList(`chat:${keyOf(chatId)}`, (asset) => attachToDraft(chatId, [asset]));

/** After sending: the text and files go, the chosen format and style stay. */
export const clearDraft = (chatId) => patchDraft(chatId, { text: '', assetIds: [] });

/** The first message creates a chat: the settings move there, "new chat" is empty again. */
export function moveNewDraft(chatId) {
  patchDraft(chatId, { ...getDraft(null), text: '', assetIds: [] });
  patchDraft(null, EMPTY);
}

export function forgetDraft(chatId) {
  drafts.delete(chatId);
  writeJson(`draft.${chatId}`, null);
}

/** Another person signed in: nothing of the previous one stays in memory. */
export function forgetDrafts() {
  drafts.clear();
  unsaved.clear();
}

export function useDraft(chatId) {
  const [, update] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    listeners.add(update);
    return () => listeners.delete(update);
  }, []);
  return getDraft(chatId);
}

function save() {
  for (const key of unsaved) {
    const draft = drafts.get(key);
    const empty = !draft || JSON.stringify(draft) === JSON.stringify(EMPTY);
    writeJson(`draft.${key}`, empty ? null : draft);
  }
  unsaved.clear();
}
window.addEventListener('pagehide', save);
