/** Styles and notes. Without a neural network for conversation they are simply added to the description of a photo. */
import { LIMITS } from '../../shared/options.js';
import { AppError } from '../../server/errors.js';
import { BUILTIN_STYLES, builtinStyle } from '../../server/knowledge/styles.js';
import { publish } from './events.js';
import * as store from './store.js';

const newestFirst = (a, b) => b.createdAt - a.createdAt;
const refuse = (message) => {
  throw new AppError('validation', { message });
};

/** Checks one text field the way the server does. */
export function textField(value, max, { min = 0, problem = 'Заполните поле.' } = {}) {
  const text = String(value ?? '').trim();
  if (text.length < min) refuse(problem);
  if (text.length > max) refuse(`Слишком длинный текст: помещается не больше ${max} символов.`);
  return text;
}

/* Styles */

const own = (id) => store.get('styles', id) ?? null;
const builtinItem = ({ id, name, description, prompt, kind, palette }) => ({ id, builtin: true, name, description, prompt, kind, palette, assetIds: [], status: 'ready', error: null, createdAt: 0 });

export function listStyles() {
  const covers = new Map();
  for (const { id, jobId, kind, createdAt } of store.all('assets')) {
    const styleId = kind === 'image' && jobId && store.get('jobs', jobId)?.styleId;
    if (styleId && createdAt > (covers.get(styleId)?.createdAt ?? 0)) covers.set(styleId, { id, createdAt });
  }
  return [...BUILTIN_STYLES.map(builtinItem), ...store.all('styles').sort(newestFirst)].map((style) => ({ ...style, coverAssetId: covers.get(style.id)?.id ?? null }));
}

export function styleForWork(id) {
  const style = builtinStyle(id) ?? own(id);
  if (!style) throw new AppError('not_found', { message: 'Этого стиля больше нет. Выберите другой.' });
  return style;
}

const checkedStyle = ({ name, description, prompt, kind }) => ({
  ...(name !== undefined && { name: textField(name, 60, { min: 1, problem: 'Придумайте название.' }) }),
  ...(description !== undefined && { description: textField(description, 300) }),
  ...(prompt !== undefined && { prompt: textField(prompt, LIMITS.promptMaxChars, { min: 3, problem: 'Опишите стиль.' }) }),
  ...(kind !== undefined && { kind }),
});

export async function createStyle({ name = '', description = '', prompt = '', kind = 'both' }) {
  const style = { id: store.newId('sty'), builtin: false, ...checkedStyle({ name, description, prompt, kind }), assetIds: [], status: 'ready', error: null, createdAt: Date.now() };
  await store.write([['styles', style]]);
  return { ...style, coverAssetId: null };
}

export async function patchStyle(id, patch) {
  if (!own(id)) throw new AppError('not_found');
  const style = { ...own(id), ...checkedStyle(patch) };
  await store.write([['styles', style]]);
  const item = listStyles().find((other) => other.id === id);
  publish('style.updated', { style: item });
  return item;
}

export async function deleteStyle(id) {
  if (!own(id)) throw new AppError('not_found');
  await store.remove('styles', [id]);
}

/* Notes */

export const listNotes = () => store.all('memories').sort(newestFirst);
const meaning = (text) => text.toLocaleLowerCase('ru').replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const noteText = (text) => textField(text, LIMITS.memoryMaxChars, { min: 2, problem: 'Напишите, что запомнить.' });

/** The same note twice stays one note. */
export async function remember({ text, kind = 'preference' }, source) {
  const clean = noteText(text);
  const same = listNotes().find((note) => meaning(note.text) === meaning(clean));
  if (!same && store.all('memories').length >= LIMITS.memoriesMax) {
    throw new AppError('conflict', { message: `Сохранено уже ${LIMITS.memoriesMax} заметок. Удалите лишние, чтобы добавить новую.` });
  }
  const note = same ? { ...same, enabled: true } : { id: store.newId('mem'), kind, text: clean, source, enabled: true, createdAt: Date.now() };
  await store.write([['memories', note]]);
  publish('memories.changed', {});
  return note;
}

export async function patchNote(id, { text, enabled }) {
  const note = store.get('memories', id);
  if (!note) throw new AppError('not_found');
  const next = { ...note, ...(text !== undefined && { text: noteText(text) }), ...(enabled !== undefined && { enabled: Boolean(enabled) }) };
  await store.write([['memories', next]]);
  publish('memories.changed', {});
  return next;
}

export async function deleteNote(id) {
  if (!store.get('memories', id)) throw new AppError('not_found');
  await store.remove('memories', [id]);
  publish('memories.changed', {});
}

const WISH_CHARS = 300;
const OPENING = /^(?:(?:я|мне|очень|больше всего|всегда|люблю|любим|нрав[а-яё]+|предпочитаю|хочу|чтобы)(?![а-яё])[\s,:-]*)+/i;
/** Endings of Russian words change, so words are compared by their beginnings. */
const stems = (text) => new Set((meaning(text).match(/[\p{L}\p{N}]{4,}/gu) ?? []).map((word) => word.slice(0, Math.max(3, Math.min(5, word.length - 1)))));

/**
 * What the notes add to a description. Preferences and rules go into every
 * photo, a fact only when the wish speaks about the same thing.
 * @returns {string} in the words of the person, or ''
 */
export function notesFor(wish) {
  const said = stems(wish);
  const lines = [];
  let room = WISH_CHARS;
  for (const { text, kind, enabled } of listNotes()) {
    if (!enabled || (kind === 'fact' && ![...stems(text)].some((stem) => said.has(stem)))) continue;
    const line = (kind === 'fact' ? text : text.replace(OPENING, '')).trim().replace(/[.!\s]+$/, '');
    if (!line || line.length > room) continue;
    room -= line.length;
    lines.push(line);
  }
  return lines.length ? `${lines.join('. ')}.` : '';
}
