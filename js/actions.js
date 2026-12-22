/** Things a person does with jobs, files and chats; used by several screens. */
import * as api from './api.js';
import { frameOf } from './media.js';
import { makePreview } from './previews.js';
import { dropAsset, getState, patchThread, putAssets, putChat, putJobs, putMessage, setState } from './store.js';
import { chatDeleted } from './sync.js';
import { files as countFiles } from './text.js';
import { ask } from './ui/dialog.js';
import { toast, toastError } from './ui/toast.js';

/** Run a request and show its error as a message. Resolves with the result or undefined. */
export async function attempt(work) {
  try {
    return await work();
  } catch (error) {
    toastError(error);
    return undefined;
  }
}

/* Jobs */

/** Start a job outside of a chat. Errors go to the form that asked for it. */
export async function startJob(request) {
  const { job } = await api.createJob(request);
  putJobs([job]);
  setState((s) => ({ studioJobs: [job.id, ...(s.studioJobs ?? []).filter((id) => id !== job.id)] }));
  return job;
}

const change = (call) => (job) => attempt(async () => putJobs([(await call(job.id)).job]));
export const confirmJob = change(api.confirmJob);
export const cancelJob = change(api.cancelJob);
export const retryJob = change(api.retryJob);

/** The same request once more: a new job with the same words, files and settings. */
export function repeatRequest({ type, title, prompt, params, inputs, styleId, characterIds, enhance, story }) {
  return { type, title, prompt, params, inputs, styleId, characterIds, enhance, ...(story ? { story } : {}) };
}

/* Files */

/** Change a file at once and put the old value back if the server refuses. */
export async function patchAsset(asset, patch) {
  putAssets([{ ...asset, ...patch }]);
  try {
    putAssets([(await api.patchAsset(asset.id, patch)).asset]);
  } catch (error) {
    putAssets([asset]);
    toastError(error);
  }
}

export const toggleFavorite = (asset) => patchAsset(asset, { favorite: !asset.favorite });

/** Pressing the same mark again takes it back. */
export function rateAsset(asset, rating) {
  const next = asset.rating === rating ? 0 : rating;
  return patchAsset(asset, { rating: next, ...(next === -1 ? {} : { ratingNote: '' }) });
}

/** Resolves to true when the files are gone. */
export async function deleteAssets(assets) {
  const one = assets.length === 1;
  const sure = await ask({
    title: one ? `Удалить ${assets[0].kind === 'video' ? 'видео' : 'фото'}?` : `Удалить ${countFiles(assets.length)}?`,
    text: 'Вернуть удалённое нельзя. Если файл нужен, сначала скачайте его.',
    confirm: 'Удалить',
    danger: true,
  });
  if (!sure) return false;
  const results = await Promise.allSettled(assets.map(({ id }) => api.deleteAsset(id).then(() => dropAsset(id))));
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) toastError(failed.reason);
  else toast({ text: one ? 'Файл удалён' : 'Файлы удалены' });
  return !failed;
}

const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };

export function fileName(asset) {
  const words = (asset.title || asset.prompt || (asset.kind === 'video' ? 'Видео' : 'Фото')).replace(/[\\/:*?"<>|\n\r]+/g, ' ').trim().slice(0, 60).trim();
  return `${words}.${EXTENSIONS[asset.mime] ?? 'bin'}`;
}

export async function downloadAssets(assets) {
  for (const asset of assets) {
    const link = document.createElement('a');
    link.href = api.downloadUrl(asset);
    link.download = fileName(asset);
    link.click();
    // Browsers drop downloads that start at the same instant.
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
}

export const canShare = () => typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([''], 'a.png', { type: 'image/png' })] });

/** Open the phone's share sheet with the file itself, not a link. */
export async function shareAsset(asset) {
  const blob = await attempt(() => api.fetchFile(asset));
  if (!blob) return;
  const file = new File([blob], fileName(asset), { type: asset.mime });
  const share = () => navigator.share({ files: [file] });
  try {
    await share();
  } catch (error) {
    if (error.name === 'AbortError') return;
    // The file took too long to load and the browser wants a new press.
    if (error.name === 'NotAllowedError') toast({ text: 'Файл готов', tone: 'good', action: { label: 'Поделиться', onSelect: () => share().catch(() => {}) } });
    else toast({ text: 'Не получилось поделиться. Скачайте файл и отправьте его сами.', tone: 'warning' });
  }
}

/** Save the picture that the player shows now as a new photo. */
export async function saveFrame(video, asset) {
  const saved = await attempt(async () => {
    const { blob, width, height } = await frameOf(video);
    const { asset: photo } = await api.uploadAsset(blob, { name: `Кадр из видео ${asset.title}`.trim(), width, height });
    makePreview(photo, blob);
    putAssets([photo]);
    return photo;
  });
  if (saved) toast({ text: 'Кадр сохранён в галерею', tone: 'good' });
  return saved;
}

/* Chats */

export async function deleteChat(chat) {
  const sure = await ask({
    title: 'Удалить чат?',
    text: `«${chat.title || 'Новый чат'}» исчезнет вместе с перепиской. Фото и видео останутся в галерее.`,
    confirm: 'Удалить',
    danger: true,
  });
  if (!sure) return;
  await attempt(async () => {
    await api.deleteChat(chat.id);
    chatDeleted(chat.id);
  });
}

/** Send a message to the assistant. Errors go to the caller, which keeps the text. */
export async function sendMessage(request) {
  const { chat, userMessage, assistantMessage } = await api.sendMessage(request);
  putChat(chat);
  if (!getState().threads[chat.id]) patchThread(chat.id, {});
  putMessage(userMessage);
  // Events may have already brought a newer version of the answer.
  putMessage(getState().messages[assistantMessage.id] ?? assistantMessage);
  return chat;
}

export const isAnswering = (state, chatId) =>
  Boolean(chatId) && (state.threads[chatId]?.ids ?? []).some((id) => state.messages[id]?.status === 'streaming');
