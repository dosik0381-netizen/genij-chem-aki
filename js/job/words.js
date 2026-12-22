/** How jobs are described in words: name, settings, stage, usual time. */
import { FREE, JOB_TYPES } from '../../shared/options.js';
import { isFree } from '../engine.js';
import { aboutSeconds, count, plural, seconds } from '../text.js';

/** Free clips move a finished photo; they must not look like generated video. */
const isMotion = (job) => job.type === 'video' && isFree();
export const jobName = (job) => (job.story ? 'История' : isMotion(job) ? 'Движение из фото' : JOB_TYPES[job.type].label);
export const isVideoJob = (job) => JOB_TYPES[job.type].media === 'video';
export const isActive = (job) => job.status === 'queued' || job.status === 'running';

const quality = (id) => (id === '4k' ? '4K' : id);

/** ["3 варианта", "9:16", "2K"] */
export function jobSettings({ type, params, story }) {
  if (story) return [count(story.scenes.length, 'сцена', 'сцены', 'сцен'), aboutSeconds(params.durationS), params.aspectRatio, !story.music && 'без музыки', !story.subtitles && 'без слов на экране'].filter(Boolean);
  const variants = params.count > 1 && count(params.count, 'вариант', 'варианта', 'вариантов');
  const size = isFree() ? null : params.size;
  const motion = isFree() && params.motion !== 'auto' && FREE.motions.find(({ id }) => id === params.motion)?.label.toLowerCase();
  const list = {
    image: [variants, params.aspectRatio, size, params.transparent && 'прозрачный фон'],
    image_edit: [variants, params.aspectRatio, params.size, params.transparent && 'прозрачный фон'],
    upscale: [params.size && `до ${params.size}`],
    cutout: [params.size],
    video: [params.durationS && seconds(params.durationS), params.aspectRatio, quality(params.resolution), motion],
    video_edit: [quality(params.resolution)],
    video_extend: [params.durationS && `ещё ${seconds(params.durationS)}`, quality(params.resolution)],
  }[type];
  return list.filter(Boolean);
}

const WORK = {
  image: 'Рисую',
  image_edit: 'Меняю фото',
  upscale: 'Увеличиваю',
  cutout: 'Убираю фон',
  video: 'Снимаю',
  video_edit: 'Меняю видео',
  video_extend: 'Снимаю продолжение',
};

export function stageLabel(job) {
  if (job.status === 'queued') return 'В очереди';
  if (job.stage === 'enhancing') return 'Уточняю описание';
  if (job.stage === 'saving') return 'Сохраняю';
  // The free service has a queue; the server says in words how long it is.
  if (/[а-яё]/i.test(job.stage ?? '')) return job.stage;
  return isMotion(job) ? 'Собираю ролик' : WORK[job.type];
}

/** Rough limits in seconds, from the experience of the models; the person's own jobs correct them. */
const USUAL = {
  '1K': [10, 30],
  '2K': [15, 40],
  '4K': [30, 80],
  '8K': [60, 180],
  '360p': [40, 120],
  '720p': [60, 180],
  '1080p': [90, 240],
  '4k': [150, 420],
};
/** The free service draws one photo at a time with a pause between them. */
const freeUsual = ({ type, params, inputs, story }) => {
  if (story) {
    const pictures = story.scenes.filter(({ assetId }) => !assetId).length;
    return [30 + pictures * 20, 120 + pictures * FREE.imageIntervalS];
  }
  if (type === 'image') return [10, FREE.imageIntervalS * (params.count ?? 1)];
  return inputs.length ? [15, 60] : [30, 60 + FREE.imageIntervalS];
};
const ENOUGH_SAMPLES = 3;

/** "обычно 15–40 секунд" */
export function usualTime(job, jobs = {}) {
  const key = job.params.resolution ?? job.params.size;
  const times = Object.values(jobs)
    .filter((other) => other.type === job.type && other.status === 'succeeded' && other.startedAt && (other.params.resolution ?? other.params.size) === key)
    .map((other) => (other.finishedAt - other.startedAt) / 1000)
    .sort((a, b) => a - b);
  if (!isFree() && times.length >= ENOUGH_SAMPLES) return `обычно около ${inTime(times[Math.floor(times.length / 2)])}`;
  const [from, to] = isFree() ? freeUsual(job) : (USUAL[key] ?? USUAL['1K']);
  if (to < 120) return `обычно ${from}–${to}\u00A0секунд`;
  return `обычно ${toMinutes(from)}–${toMinutes(to)}\u00A0${plural(toMinutes(to), 'минута', 'минуты', 'минут')}`;
}

const toMinutes = (value) => Math.max(1, Math.round(value / 60));

function inTime(value) {
  if (value < 90) return `${Math.max(5, Math.round(value / 5) * 5)}\u00A0секунд`;
  const minutes = Math.round(value / 60);
  return count(minutes, 'минуты', 'минут', 'минут');
}

/** Shape of the result before it exists. */
export function expectedRatio(job, sourceRatio = null) {
  const [width, height] = (job.params.aspectRatio ?? '').split(':').map(Number);
  if (width && height) return width / height;
  return sourceRatio ?? (isVideoJob(job) ? 16 / 9 : 1);
}
