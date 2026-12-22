/** The voices of the story films. A model is loaded once and stays in this browser until everything is erased. */
import { AppError } from '../../server/errors.js';
import { VOICES } from '../../shared/story.js';

const HOST = 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/';
const STORE = 'aki-voices';
const FILES = ['.onnx', '.onnx.json'];

const addressOf = (voice, file) => `${HOST}${voice.file}${file}`;
/** Without a place to keep files the voice still works, it is only loaded every time. */
const openPlace = () => globalThis.caches?.open(STORE).catch(() => null) ?? Promise.resolve(null);

/** @returns {Promise<string[]>} ids of the voices that need no loading */
export async function savedVoices() {
  const place = await openPlace();
  if (!place) return [];
  const has = async (voice) => (await Promise.all(FILES.map((file) => place.match(addressOf(voice, file))))).every(Boolean);
  const answers = await Promise.all(VOICES.map(has));
  return VOICES.filter((_, index) => answers[index]).map(({ id }) => id);
}

export const forgetVoices = () => globalThis.caches?.delete(STORE).catch(() => {});

/** @returns {Promise<{model:ArrayBuffer, config:object}>} */
async function modelOf(voice, { signal, onStage }) {
  const place = await openPlace();
  const read = async (file, onProgress) => {
    const url = addressOf(voice, file);
    const saved = await place?.match(url);
    const blob = saved ? await saved.blob() : await load(url, { signal, onProgress });
    const isWhole = file === '.onnx' ? blob.size === voice.bytes : blob.size > 0;
    if (!isWhole) {
      await place?.delete(url);
      throw new AppError('ai_network', { retryable: true, message: 'Голос скачался не полностью. Нажмите «Повторить».' });
    }
    // A full phone is no reason to stop: this film gets its voice anyway.
    if (!saved) await place?.put(url, new Response(blob)).catch((error) => console.warn('The voice was not saved', error));
    return blob;
  };
  const megabytes = (count) => Math.round(count / 1e6);
  const settings = await read('.onnx.json');
  const model = await read('.onnx', (count) => onStage(`Скачиваем голос: ${megabytes(count)} из ${megabytes(voice.bytes)} МБ`));
  return { model: await model.arrayBuffer(), config: JSON.parse(await settings.text()) };
}

async function load(url, { signal, onProgress }) {
  try {
    const response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const parts = [];
    let count = 0;
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return new Blob(parts);
      parts.push(value);
      count += value.length;
      onProgress?.(count);
    }
  } catch (cause) {
    if (signal.aborted) throw new AppError('cancelled', { cause });
    throw new AppError('ai_network', { retryable: true, cause, message: 'Не получилось скачать голос с huggingface.co. Проверьте интернет и нажмите «Повторить».' });
  }
}

/** The worker and its engine are files of the site, so they can fail to load like any other file. */
const voiceError = (cause) =>
  /fetch|network|HTTP \d|did not start/i.test(cause.message)
    ? new AppError('ai_network', { retryable: true, cause, message: 'Не получилось загрузить программу для голоса. Проверьте интернет и нажмите «Повторить».' })
    : new AppError('ai_failed', { cause, message: 'Голос не получился. Возможно, телефону не хватило памяти: закройте другие вкладки и приложения и нажмите «Повторить».' });

/**
 * Reads the scenes aloud.
 * @param {{voice:object, scenes:{title:string, sentences:string[]}[], music:boolean, signal:AbortSignal, onStage:(text:string) => void}} request
 * @returns {Promise<{sound:Float32Array, duration:number, scenes:object[], subtitles:object[]}>} see `planFilm`
 */
export async function tell({ voice, scenes, music, signal, onStage }) {
  const { model, config } = await modelOf(voice, { signal, onStage });
  if (signal.aborted) throw new AppError('cancelled');
  onStage('Готовим голос');
  const worker = new Worker(new URL('./voice-worker.js', import.meta.url), { type: 'module' });
  try {
    return await new Promise((resolve, reject) => {
      const fail = (cause) => reject(voiceError(cause));
      signal.addEventListener('abort', () => reject(new AppError('cancelled')), { once: true });
      worker.onerror = (event) => fail(new Error(event.message || 'The voice worker did not start'));
      worker.onmessage = ({ data }) => {
        if (data.film) resolve(data.film);
        else if (data.error) fail(new Error(data.error));
        else onStage(`Читаем текст: ${data.done} из ${data.of}`);
      };
      worker.postMessage({ model, config, scenes, music, slower: voice.slower }, [model]);
    });
  } finally {
    worker.terminate();
  }
}
