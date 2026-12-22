/** Making photos and clips. Everything runs in this page: photos come from pollinations.ai, clips are drawn by the phone. */
import { DEFAULTS, FREE, LIMITS, VIDEO_ASPECTS } from '../../shared/options.js';
import { AppError, toAppError } from '../../server/errors.js';
import { Line } from '../../server/ai/free/line.js';
import { photoSize } from '../../server/ai/free/photo-size.js';
import { PhotoService } from '../../server/ai/free/photo-service.js';
import { Translator, isRussian } from '../../server/ai/free/translator.js';
import { buildPrompt } from '../../server/ai/prompts.js';
import { shorten } from '../../server/ai/text.js';
import * as assets from './assets.js';
import { makeClip } from './clip.js';
import { publish } from './events.js';
import * as store from './store.js';
import { checkStory, makeStory } from './story.js';
import { notesFor, styleForWork, textField } from './teach.js';

const TITLE_CHARS = 60;
const TRANSLATIONS_MAX = 300;
const PHOTOS_URL = 'https://image.pollinations.ai';
const TRANSLATOR_URL = 'https://api.mymemory.translated.net';
export const INTERRUPTED = { code: 'interrupted', message: 'Страницу закрыли или обновили, и работа прервалась. Нажмите «Повторить».' };

const isActive = ({ status }) => status === 'queued' || status === 'running';
const running = new Map(); // job id -> AbortController
const stages = new Map(); // job id -> what is happening now; not worth keeping
const waiting = new Map(); // job id -> callbacks of `wait`
const clips = new Line();
let photos;
let translator;
let storyTranslator;

/** Finished translations are kept: the free translator has a daily quota. */
class Translations extends Map {
  set(key, value) {
    super.set(key, value);
    store.saveSetting('translations', [...this].slice(-TRANSLATIONS_MAX)).catch(() => {});
    return this;
  }
}

const translations = new Translations();

/** @param {Set<string>} tabs open tabs of this site; work of the closed ones is over */
export async function startJobs(tabs) {
  photos = new PhotoService({ baseUrl: () => PHOTOS_URL, where: 'на этом устройстве' });
  for (const [key, value] of store.setting('translations', [])) Map.prototype.set.call(translations, key, value);
  translator = new Translator({ baseUrl: () => TRANSLATOR_URL, cache: translations, wayOut: 'Можно написать описание по-английски.' });
  const wayOut = 'Нажмите «Изменить запрос» и поставьте в сцены свои фото или опишите картинки по-английски. Можно и подождать до завтра: готовые картинки сохранятся.';
  storyTranslator = new Translator({ baseUrl: () => TRANSLATOR_URL, cache: translations, wayOut });
  const lost = store.all('jobs').filter((job) => isActive(job) && !tabs.has(job.tab));
  if (lost.length) await store.write(lost.map((job) => ['jobs', { ...job, status: 'failed', error: INTERRUPTED, finishedAt: Date.now() }]));
}

/** The same shape as the server sends. */
export function toJob({ tab: _tab, ...job }) {
  return { ...job, stage: stages.get(job.id) ?? null, assets: assets.byJob(job.id).map(assets.toAsset) };
}

export function find(id) {
  const job = store.get('jobs', id);
  if (!job) throw new AppError('not_found');
  return job;
}

export const list = ({ active, limit = 50 } = {}) =>
  store.all('jobs').filter((job) => !active || isActive(job)).sort((a, b) => b.createdAt - a.createdAt).slice(0, limit).map(toJob);

const tell = (id) => store.get('jobs', id) && publish('job.updated', { job: toJob(store.get('jobs', id)) });

export async function create(request, { chatId = null, messageId = null } = {}) {
  const checked = check(request);
  const job = {
    ...{ id: store.newId('job'), type: request.type, status: 'queued', title: textField(request.title, 120) || shorten(checked.prompt, TITLE_CHARS), promptFinal: null },
    ...checked,
    ...{ characterIds: [], enhance: false, estimateUsd: 0, costUsd: 0, error: null, chatId, messageId, createdAt: Date.now(), startedAt: null, finishedAt: null },
    tab: store.tabId,
  };
  await store.write([['jobs', job]]);
  tell(job.id);
  launch(job.id);
  return find(job.id);
}

const refuse = (message) => {
  throw new AppError('validation', { message });
};
const oneOf = (list, value, fallback) => (list.includes(value) ? value : fallback);
const whole = (value, { min, max, fallback }) => Math.min(max, Math.max(min, Math.round(Number(value)) || fallback));

/** The rules of the free mode, see server/schemas.js and `fitFreeMode` in server/jobs.js. */
function check({ type, prompt, params = {}, inputs = [], styleId = null, story = null }) {
  if (type === 'video' && story) return checkStory(story);
  if (!FREE.jobTypes.includes(type)) throw new AppError('needs_paid', { message: 'Бесплатный сервис этого не умеет. Можно создать новое фото или собрать ролик из фото.' });
  const wish = textField(prompt, LIMITS.promptMaxChars, { min: 1, problem: 'Опишите, что хотите получить.' });
  if (styleId) styleForWork(styleId);
  if (type === 'image') {
    if (inputs.length > 0) refuse('Бесплатный сервис рисует только по словам, фото ему передать нельзя.');
    const aspectRatio = params.aspectRatio ?? null;
    if (aspectRatio && !FREE.imageAspects.includes(aspectRatio)) refuse(`Формат ${aspectRatio} не получится. Выберите другой.`);
    return { prompt: wish, inputs: [], styleId, params: { aspectRatio, size: '1K', count: whole(params.count, { min: 1, max: LIMITS.imageCountMax, fallback: 1 }), transparent: false } };
  }
  if (inputs.length > FREE.videoPhotosMax) refuse(`В один ролик помещается не больше ${FREE.videoPhotosMax} фото.`);
  for (const { assetId } of inputs) if (assets.find(assetId).kind !== 'image') refuse('Ролик собирается только из фото. Из видео можно сохранить кадр и взять его.');
  return {
    ...{ prompt: wish, inputs: inputs.map(({ assetId, role }) => ({ assetId, role })), styleId },
    params: {
      aspectRatio: oneOf(VIDEO_ASPECTS.map(({ id }) => id), params.aspectRatio, DEFAULTS.video.aspectRatio),
      resolution: oneOf(FREE.videoResolutions, params.resolution, '720p'),
      durationS: whole(params.durationS, { ...FREE.videoDuration, fallback: FREE.videoDuration.default }),
      motion: oneOf(FREE.motions.map(({ id }) => id), params.motion, 'auto'),
    },
  };
}

export function cancel(id) {
  const job = find(id);
  if (!isActive(job)) return job;
  finish(id, 'cancelled');
  running.get(id)?.abort();
  return find(id);
}

/** The same job once more; photos it has already made are not made again. */
export function retry(id) {
  const job = find(id);
  if (isActive(job)) return job;
  if (job.status === 'succeeded') throw new AppError('conflict', { message: 'Это уже готово. Чтобы получить ещё вариант, создайте новое задание.' });
  store.change('jobs', id, { status: 'queued', error: null, startedAt: null, finishedAt: null, tab: store.tabId });
  tell(id);
  launch(id);
  return find(id);
}

/** Resolves when the job is finished, whatever the result. */
export async function wait(id, signal) {
  while (isActive(find(id))) {
    if (signal.aborted) throw new AppError('cancelled', { cause: signal.reason });
    await new Promise((resolve) => {
      waiting.set(id, [...(waiting.get(id) ?? []), resolve]);
      signal.addEventListener('abort', resolve, { once: true });
    });
  }
  return find(id);
}

export async function forgetAllJobs() {
  for (const controller of running.values()) controller.abort();
  translations.clear();
}

async function launch(id) {
  const controller = new AbortController();
  running.set(id, controller);
  keepAwake();
  const { signal } = controller;
  try {
    store.change('jobs', id, { status: 'running', startedAt: Date.now() });
    stage(id, 'generating', signal);
    const job = find(id);
    const errors = job.type === 'image' ? await makePhotos(job, signal) : job.story ? await makeTold(job, signal) : await makeMotion(job, signal);
    if (errors.length > 0 && assets.byJob(id).length === 0) throw errors[0];
    if (!signal.aborted) finish(id, 'succeeded');
  } catch (error) {
    const problem = withoutInternet(toAppError(error));
    if (!signal.aborted) {
      if (problem.cause) console.warn(`Job ${id}:`, String(problem.cause));
      finish(id, 'failed', problem.code === 'internal' && error !== problem ? new AppError('ai_failed') : problem);
    }
  } finally {
    // The same job can already be running again.
    if (running.get(id) === controller) running.delete(id);
    keepAwake();
  }
}

/** Without internet the advice to change the text would only confuse. */
const withoutInternet = (problem) =>
  !navigator.onLine && ['translation_failed', 'ai_network'].includes(problem.code) ? new AppError('ai_network', { cause: problem.cause, message: 'Нет интернета. Проверьте связь и нажмите «Повторить».' }) : problem;

/** @returns {Promise<Error[]>} what went wrong with single photos */
async function makePhotos(job, signal) {
  const prompt = await englishPrompt(job, signal);
  const missing = Math.max(0, job.params.count - assets.byJob(job.id).length);
  const one = async () => savePhoto(job, await photo(job, prompt, signal), prompt, { jobId: job.id, params: job.params }, signal);
  const results = await Promise.allSettled(Array.from({ length: missing }, one));
  return results.filter(({ status }) => status === 'rejected').map(({ reason }) => reason);
}

/** Without photos one is made from the words first; it stays in the gallery, and a repeat moves the same photo. */
async function makeMotion(job, signal) {
  const { aspectRatio, resolution, durationS, motion } = job.params;
  let { inputs } = job;
  let prompt = null;
  if (inputs.length === 0) {
    prompt = await englishPrompt(job, signal);
    const made = await savePhoto(job, await photo(job, prompt, signal), prompt, { params: { aspectRatio } }, signal);
    inputs = [{ assetId: made.id, role: 'first_frame' }];
    store.change('jobs', job.id, { inputs });
    tell(job.id);
  }
  const order = ['first_frame', 'last_frame', 'reference'];
  const files = [...inputs].sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role)).map(({ assetId }) => assets.find(assetId) && assets.fileOf(assetId));
  let told = -1;
  const onProgress = (share) => {
    const percent = Math.floor(share * 20) * 5;
    if (percent > told) stage(job.id, `Собираем ролик: ${(told = percent)}%`, signal);
  };
  stage(job.id, 'Собираем ролик', signal);
  const { blob, ...facts } = await clips.run(() => makeClip({ photos: files, aspectRatio, resolution, durationS, motion, signal, onProgress }), {
    signal,
    onPlace: () => stage(job.id, 'Ждём, пока соберётся другой ролик', signal),
  });
  stage(job.id, 'saving', signal);
  if (signal.aborted) throw new AppError('cancelled');
  await assets.create({ blob, ...facts, origin: 'generated', title: job.title, prompt: job.prompt, promptFinal: prompt, model: 'движение из фото', params: job.params, jobId: job.id, parentId: inputs[0].assetId });
  return [];
}

/** A story with a voice, see story.js. Its pictures stay in the gallery like any other photo. */
async function makeTold(job, signal) {
  const onStage = (text) => stage(job.id, text, signal);
  const { blob, ...facts } = await makeStory(job, {
    ...{ signal, onStage },
    toEnglish: (text, language) => storyTranslator.toEnglish(text, signal, language),
    draw: async (prompt, scene, onWait) => {
      const drawn = await photos.picture({ prompt, ...photoSize('9:16'), signal, onStage: onWait });
      return savePhoto({ ...job, title: shorten(scene.text, TITLE_CHARS), prompt: scene.picture || scene.text }, drawn, prompt, { params: { aspectRatio: '9:16' } }, signal);
    },
    inLine: (work) => clips.run(work, { signal, onPlace: () => onStage('Ждём, пока соберётся другой ролик') }),
  });
  stage(job.id, 'saving', signal);
  if (signal.aborted) throw new AppError('cancelled');
  await assets.create({ blob, ...facts, origin: 'generated', title: job.title, prompt: job.prompt, model: 'история с озвучкой', params: job.params, jobId: job.id });
  return [];
}

/** The photo service understands only English, so the wish, the notes and an own style are translated. */
async function englishPrompt(job, signal) {
  const english = async (text) => {
    if (!isRussian(text)) return text;
    stage(job.id, 'enhancing', signal);
    return translator.toEnglish(text, signal);
  };
  const wish = await english(job.prompt);
  const notes = await english(notesFor(job.prompt));
  const chosen = job.styleId ? styleForWork(job.styleId) : null;
  const style = chosen && { prompt: await english(chosen.prompt) };
  const prompt = buildPrompt({ type: 'image', wish: [wish, notes].filter(Boolean).join('\n\n'), style });
  store.change('jobs', job.id, { promptFinal: prompt });
  stage(job.id, 'generating', signal);
  return prompt;
}

const photo = (job, prompt, signal) => photos.picture({ prompt, ...photoSize(job.params.aspectRatio ?? '1:1'), signal, onStage: (text) => stage(job.id, text, signal) });

async function savePhoto(job, { buffer, mime }, promptFinal, more, signal) {
  const blob = new Blob([buffer], { type: mime });
  const size = await createImageBitmap(blob).catch((cause) => {
    throw new AppError('ai_empty', { cause, message: 'Бесплатный сервис прислал испорченное фото. Попробуйте ещё раз.' });
  });
  const { width, height } = size;
  size.close();
  if (signal.aborted) throw new AppError('cancelled');
  const asset = await assets.create({ blob, width, height, origin: 'generated', title: job.title, prompt: job.prompt, promptFinal, model: 'pollinations.ai', ...more });
  tell(job.id);
  return asset;
}

function stage(id, text, signal) {
  if (signal.aborted || stages.get(id) === text) return;
  stages.set(id, text);
  tell(id);
}

function finish(id, status, problem = null) {
  stages.delete(id);
  store.change('jobs', id, { status, error: problem && (problem.toJSON?.() ?? problem), finishedAt: Date.now() });
  tell(id);
  for (const wake of waiting.get(id) ?? []) wake();
  waiting.delete(id);
}

/* A phone that falls asleep stops the page, so the screen stays on while something is being made. */

let lock = null;
async function keepAwake() {
  if (running.size === 0) {
    lock?.release().catch(() => {});
    lock = null;
  } else if (!document.hidden && navigator.wakeLock && (!lock || lock.released)) {
    lock = await navigator.wakeLock.request('screen').catch(() => null);
    if (running.size === 0) keepAwake();
  }
}
document.addEventListener('visibilitychange', keepAwake);
