/** The conversation with the simple assistant of the free mode. It runs in the page and keeps its answers in the browser. */
import { DEFAULTS, FREE, LIMITS } from '../../shared/options.js';
import { AppError, toAppError } from '../../server/errors.js';
import { SimpleBrain } from '../../server/ai/simple-brain.js';
import { shorten } from '../../server/ai/text.js';
import * as assets from './assets.js';
import { publish } from './events.js';
import * as jobs from './jobs.js';
import * as store from './store.js';
import { storyFromText } from './story.js';
import { remember, styleForWork, textField } from './teach.js';

const TITLE_CHARS = 60;
const RECENT = 60;
const STOPPED = 'stopped by the person';
const brain = new SimpleBrain({
  intro: 'Я понимаю только простые команды и описания, свободно поговорить со мной не получится. Пока я работаю, не закрывайте страницу.',
  needsPaid: 'Бесплатный сервис этого не умеет.',
  stories: true,
});
const turns = new Map(); // chat id -> {id, controller}
let prefsOf = () => ({});

/** @param {Set<string>} tabs open tabs  @param {() => object} prefs the usual settings of the person */
export async function startChats(tabs, prefs) {
  prefsOf = prefs;
  const lost = store.all('messages').filter(({ status, tab }) => status === 'streaming' && !tabs.has(tab));
  // The card of the photo already says that the work was interrupted and offers to repeat it.
  const ending = ({ parts }) => (parts.some(({ type }) => type === 'job') ? { status: 'done' } : { status: 'error', error: jobs.INTERRUPTED });
  if (lost.length) await store.write(lost.map((message) => ['messages', { ...message, ...ending(message) }]));
}

const toMessage = ({ tab: _tab, seq: _seq, ...message }) => message;
const toChat = ({ introduced: _introduced, ...chat }) => chat;

export const listChats = () => store.all('chats').sort((a, b) => b.updatedAt - a.updatedAt).map(toChat);
const inChat = (chatId) => store.all('messages').filter((message) => message.chatId === chatId).sort((a, b) => a.seq - b.seq);

function chatOf(id) {
  const chat = store.get('chats', id);
  if (!chat) throw new AppError('not_found', { message: 'Этого чата больше нет.' });
  return chat;
}

function answerOf(id) {
  const message = store.get('messages', id);
  if (message?.role !== 'assistant') throw new AppError('not_found');
  return message;
}

function changeChat(id, patch) {
  const chat = store.change('chats', id, patch);
  if (chat) publish('chat.updated', { chat: toChat(chat) });
  return chat && toChat(chat);
}

function changeMessage(id, patch) {
  const message = store.change('messages', id, patch);
  if (message) publish('message.updated', { message: toMessage(message) });
  return message && toMessage(message);
}

export const rename = (id, title) => changeChat(chatOf(id).id, { title: textField(title, 120, { min: 1, problem: 'Придумайте название.' }) });

/** Files and running work stay: they belong to the gallery. */
export async function removeChat(id) {
  chatOf(id);
  turns.get(id)?.controller.abort();
  turns.delete(id);
  await store.write([['chats', { id }, null], ...inChat(id).map((message) => ['messages', message, null])]);
  publish('chat.deleted', { id });
}

const idsOf = (parts, type, key) => [...new Set(parts.filter((part) => part.type === type).map((part) => part[key]))];
const known = (kind, ids) => ids.map((id) => store.get(kind, id)).filter(Boolean);

export function messages(chatId, { before, limit = 50 } = {}) {
  chatOf(chatId);
  const all = inChat(chatId);
  const end = before ? all.findIndex(({ id }) => id === before) : all.length;
  const page = all.slice(Math.max(0, end - limit), end);
  const parts = page.flatMap((message) => message.parts);
  return {
    items: page.map(toMessage),
    jobs: known('jobs', idsOf(parts, 'job', 'jobId')).map(jobs.toJob),
    assets: known('assets', idsOf(parts, 'asset', 'assetId')).map(assets.toAsset),
    hasMore: end > limit,
  };
}

export async function send({ chatId = null, text = '', assetIds = [], mode = 'auto', params = {}, styleId = null }) {
  const words = textField(text, LIMITS.messageMaxChars);
  if (!words && assetIds.length === 0) throw new AppError('validation', { message: 'Напишите сообщение.' });
  if (chatId) assertQuiet(chatOf(chatId).id);
  assetIds.forEach(assets.find);
  if (styleId) styleForWork(styleId);
  const now = Date.now();
  const chat = chatId ? { ...chatOf(chatId), updatedAt: now } : { id: store.newId('cht'), title: shorten(words, TITLE_CHARS) || 'Мои файлы', createdAt: now, updatedAt: now };
  const seq = (inChat(chat.id).at(-1)?.seq ?? 0) + 1;
  const base = { chatId: chat.id, error: null, rating: 0, costUsd: 0, createdAt: now };
  const parts = [...(words ? [{ type: 'text', text: words }] : []), ...assetIds.map((assetId) => ({ type: 'asset', assetId }))];
  const question = { id: store.newId('msg'), role: 'user', status: 'done', parts, meta: { mode, params, styleId, characterIds: [] }, seq, ...base };
  const answer = { id: store.newId('msg'), role: 'assistant', status: 'streaming', parts: [], meta: {}, seq: seq + 1, tab: store.tabId, ...base };
  await store.write([['chats', chat], ['messages', question], ['messages', answer]]);
  publish('chat.updated', { chat: toChat(chat) });
  run(question, answer);
  return { chat: toChat(chat), userMessage: toMessage(question), assistantMessage: toMessage(answer) };
}

export function stop(id) {
  const message = answerOf(id);
  const turn = turns.get(message.chatId);
  if (turn?.id === id) turn.controller.abort(STOPPED);
  return toMessage(answerOf(id));
}

export function again(id) {
  const message = answerOf(id);
  assertQuiet(message.chatId);
  const all = inChat(message.chatId);
  const question = all.findLast(({ role, seq }) => role === 'user' && seq < message.seq);
  if (all.at(-1).id !== id || !question) throw new AppError('conflict', { message: 'Повторить можно только последний ответ.' });
  const fresh = changeMessage(id, { status: 'streaming', parts: [], meta: {}, error: null, rating: 0, tab: store.tabId });
  run(question, answerOf(id));
  return fresh;
}

export function rate(id, rating) {
  answerOf(id);
  return changeMessage(id, { rating });
}

function assertQuiet(chatId) {
  if (turns.has(chatId)) throw new AppError('conflict', { message: 'Ассистент ещё отвечает. Дождитесь ответа или остановите его.' });
}

/** Files attached in this chat or made in it, newest first. */
function filesOf(chatId) {
  const parts = inChat(chatId).flatMap((message) => message.parts);
  const used = known('jobs', idsOf(parts, 'job', 'jobId')).flatMap((job) => [...assets.byJob(job.id).map(({ id }) => id), ...job.inputs.map(({ assetId }) => assetId)]);
  return known('assets', [...new Set([...idsOf(parts, 'asset', 'assetId'), ...used])]).sort((a, b) => b.createdAt - a.createdAt).slice(0, RECENT);
}

/* One answer */

async function run(question, answer) {
  const { id, chatId } = answer;
  const controller = new AbortController();
  const { signal } = controller;
  const turn = { id, controller };
  turns.set(chatId, turn);
  const parts = [];
  const add = (part) => {
    if (signal.aborted) return;
    parts.push(part);
    changeMessage(id, { parts: [...parts] });
  };
  const status = (label) => publish('message.status', { chatId, messageId: id, label });
  const end = (patch) => {
    if (turns.get(chatId) !== turn) return; // the chat was deleted
    turns.delete(chatId);
    changeMessage(id, patch);
    changeChat(chatId, { updatedAt: Date.now() });
  };
  // "Stop" works at once, also while a photo is still on its way.
  signal.addEventListener('abort', () => end({ status: 'stopped' }), { once: true });
  try {
    const { text = '' } = question.parts.find(({ type }) => type === 'text') ?? {};
    const { state } = await brain.runTurn({
      state: { introduced: store.get('chats', chatId)?.introduced },
      message: { text, mode: question.meta.mode, attachments: known('assets', idsOf(question.parts, 'asset', 'assetId')), recent: filesOf(chatId) },
      callTool: (call) => use(call, { question, answer, signal, add, status }),
      onText: (words) => add({ type: 'text', text: words }),
      signal,
    });
    store.change('chats', chatId, { introduced: state.introduced });
    end({ status: 'done' });
  } catch (error) {
    if (!signal.aborted) end({ status: 'error', error: explain(error) });
  }
}

function explain(error) {
  const problem = toAppError(error);
  if (problem.code === 'internal' && problem !== error) console.error(error);
  return (problem.code === 'internal' && problem !== error ? new AppError('brain_failed') : problem).toJSON();
}

/** The tools the simple assistant uses. A problem is an answer, not an exception. */
async function use({ name, args }, { question, answer, signal, add, status }) {
  const from = { chatId: answer.chatId, messageId: answer.id };
  const { params = {}, styleId = null } = question.meta;
  try {
    if (name === 'remember') {
      const note = await remember(args, 'assistant');
      add({ type: 'memory', memoryId: note.id, text: note.text, action: 'saved' });
      return {};
    }
    status(name === 'create_image' ? 'Создаю фото' : 'Готовлю ролик');
    const request = name === 'create_image' ? photoRequest(args, params) : name === 'create_story' ? storyFromText(args.text) : clipRequest(args, params);
    const job = await jobs.create({ prompt: args.prompt, title: args.title, styleId, ...request }, from);
    if (signal.aborted) jobs.cancel(job.id); // stopped while the job was being saved
    add({ type: 'job', jobId: job.id });
    if (name !== 'create_image') return {};
    // The words "Готово" must come after the photo.
    signal.addEventListener('abort', () => jobs.cancel(job.id), { once: true });
    const done = await jobs.wait(job.id, signal);
    if (assets.byJob(job.id).length > 0) return {};
    return { isError: true, message: done.status === 'cancelled' ? 'Остановлено.' : 'Фото не получилось, причина написана выше.' };
  } catch (error) {
    if (signal.aborted) throw error;
    return { isError: true, message: explain(error).message };
  } finally {
    if (!signal.aborted) status(null);
  }
}

/** What was said wins, then the choice next to the message box, then the usual settings; as in server/ai/toolbox.js. */
function photoRequest(args, params) {
  const { image = {} } = prefsOf();
  return { type: 'image', params: { aspectRatio: args.aspect_ratio ?? params.imageAspect ?? image.aspectRatio, count: args.count ?? params.imageCount ?? image.count } };
}

function clipRequest(args, params) {
  const { video = {} } = prefsOf();
  const ids = [args.first_frame_id, ...(args.reference_ids ?? [])].filter(Boolean);
  const first = ids[0] && assets.find(ids[0]);
  const shape = first?.width && first.height ? (first.height > first.width ? '9:16' : '16:9') : undefined;
  return {
    type: 'video',
    inputs: ids.map((assetId) => ({ assetId, role: assetId === args.first_frame_id ? 'first_frame' : 'reference' })),
    params: {
      aspectRatio: args.aspect_ratio ?? params.videoAspect ?? shape ?? video.aspectRatio ?? DEFAULTS.video.aspectRatio,
      resolution: args.resolution ?? params.videoResolution ?? video.resolution,
      durationS: args.duration_s ?? params.videoDurationS ?? video.durationS ?? FREE.videoDuration.default,
      motion: args.motion,
    },
  };
}
