/**
 * What the buttons under a result do. In a chat they talk to the assistant, so
 * the result stays in the conversation; elsewhere they open the studio or start
 * a job directly.
 *
 * A place is `{kind:'chat', chatId}`, `{kind:'studio'}` or `{kind:'gallery'}`.
 */
import { attempt, repeatRequest, sendMessage, startJob } from '../actions.js';
import { loadJob } from '../data.js';
import { attachToDraft, getDraft, patchDraft } from '../drafts.js';
import { isFree } from '../engine.js';
import { go } from '../router.js';
import { storyForm } from '../studio/story.js';
import { addExample, openStudio } from '../studio-form.js';
import { getState, setState } from '../store.js';
import { aboutUsd } from '../text.js';
import { toast } from '../ui/toast.js';

let focusBox = () => {};
/** The message box registers itself here. */
export function setComposerFocus(focus) {
  focusBox = focus;
}

/** Put the cursor into the message box after the page has been drawn. */
export const focusComposer = () => setTimeout(() => focusBox(), 60);

/** Put files into the message box of a chat; `null` = a new chat. */
export function continueInChat(chatId, assets, { text = '', mode } = {}) {
  attachToDraft(chatId, assets);
  patchDraft(chatId, { ...(getDraft(chatId).text ? {} : { text }), ...(mode ? { mode } : {}) });
  setState({ viewer: null });
  go(chatId ? `/chat/${chatId}` : '/chat');
  focusComposer();
}

const say = (place, asset, text, mode = 'auto', params = {}) => {
  setState({ viewer: null });
  return attempt(() => sendMessage({ chatId: place.chatId, text, assetIds: asset ? [asset.id] : [], mode, params }));
};

/** Start a studio job; from other screens also tell where the result will be. */
async function runInStudio(request, place) {
  const job = await attempt(() => startJob(request));
  if (!job) return;
  const open = () => {
    setState({ viewer: null });
    go('/studio');
  };
  if (place.kind === 'studio') setState({ viewer: null });
  else toast({ text: `Запустили${isFree() ? '' : `, ${aboutUsd(job.estimateUsd)}`}. Результат появится в студии`, action: { label: 'Открыть', onSelect: open } });
}

const inChat = (place) => place.kind === 'chat';

export function editAsset(asset, place) {
  if (inChat(place)) continueInChat(place.chatId, [asset]);
  else openStudio('edit', { sourceId: asset.id, action: 'words', maskId: null });
}

export function animateAsset(asset, place) {
  const aspectRatio = asset.height > asset.width ? '9:16' : '16:9';
  if (isFree()) {
    // Nothing to describe: the photo itself is moved.
    if (inChat(place)) say(place, asset, 'Оживи это фото', 'video', { videoAspect: aspectRatio });
    else openStudio('video', { freeWay: 'photos', photoIds: [asset.id], aspectRatio });
  } else if (inChat(place)) continueInChat(place.chatId, [asset], { text: 'Оживи это фото: ', mode: 'video' });
  else openStudio('video', { way: 'photo', firstId: asset.id, lastId: null, aspectRatio });
}

/** Change the description and draw again: the free service cannot change a finished photo. */
export function editWords(asset, place, job) {
  if (inChat(place)) return continueInChat(place.chatId, [], { text: asset.prompt, mode: 'image' });
  return job ? reuseSettings(job) : openStudio('photo', { prompt: asset.prompt });
}

export function extendVideo(asset, place) {
  if (inChat(place)) continueInChat(place.chatId, [asset], { text: 'Продли это видео: ' });
  else openStudio('edit', { sourceId: asset.id, action: 'extend' });
}

export async function makeVariant(asset, place) {
  if (inChat(place)) {
    return isFree() && asset.prompt ? say(place, null, asset.prompt, 'image', { imageAspect: asset.params.aspectRatio }) : say(place, asset, 'Сделай ещё один вариант', asset.kind);
  }
  const job = asset.jobId && (getState().jobs[asset.jobId] ?? (await attempt(() => loadJob(asset.jobId))));
  if (!job) return undefined;
  const request = repeatRequest(job);
  return runInStudio(request.type === 'image' ? { ...request, params: { ...request.params, count: 1 } } : request, place);
}

export function enlargeAsset(asset, place, size) {
  if (inChat(place)) return say(place, asset, `Увеличь до ${size}`, 'image');
  return runInStudio({ type: 'upscale', prompt: '', params: { size }, inputs: [{ assetId: asset.id, role: 'source' }] }, place);
}

export function cutOutAsset(asset, place) {
  if (inChat(place)) return say(place, asset, 'Убери фон', 'image');
  return runInStudio({ type: 'cutout', prompt: '', params: {}, inputs: [{ assetId: asset.id, role: 'source' }] }, place);
}

export function useAsExample(asset, place) {
  if (inChat(place)) return continueInChat(place.chatId, [asset], { text: 'Используй это фото как пример: ' });
  return addExample(asset);
}

/** Fill the studio form with everything the job was made from. */
export function reuseSettings(job) {
  if (job.story) return openStudio('story', storyForm(job));
  const { type, prompt, params, inputs, styleId, characterIds, enhance } = job;
  const of = (role) => inputs.filter((input) => input.role === role).map((input) => input.assetId);
  const common = { prompt, styleId, characterIds, enhance, refs: of('reference') };
  if (type === 'image') return openStudio('photo', { ...common, ...params });
  if (type === 'video') {
    const photoIds = inputs.map((input) => input.assetId);
    if (isFree()) return openStudio('video', { ...common, refs: [], ...params, photoIds, freeWay: photoIds.length ? 'photos' : 'text' });
    const way = of('first_frame').length ? 'photo' : of('reference').length ? 'examples' : 'text';
    return openStudio('video', { ...common, ...params, way, firstId: of('first_frame')[0] ?? null, lastId: of('last_frame')[0] ?? null });
  }
  const source = { ...common, sourceId: of('source')[0] ?? null, maskId: of('mask')[0] ?? null };
  const special = {
    image_edit: { ...params, action: of('mask').length ? 'mask' : 'words' },
    upscale: { upscaleSize: params.size, action: 'upscale' },
    cutout: { cutoutSize: params.size, action: 'cutout', subject: prompt, prompt: '' },
    video_edit: { ...params, action: 'words' },
    video_extend: { ...params, action: 'extend' },
  };
  return openStudio('edit', { ...source, ...special[type] });
}
