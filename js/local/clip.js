/**
 * "Movement from photos" made by the phone itself: the same movements and
 * cross-fades as server/ai/free/motion.js, drawn on a canvas and turned into
 * an MP4 file. Photos never leave the phone.
 */
import { AppError } from '../../server/errors.js';
import { CROP_FROM_TOP, CROP_KEEPS_MIN, FPS, frameSize, keptByCrop, moveOf, timeline, travelOf } from '../../server/ai/free/motion.js';
import { decode } from '../media.js';
import { writeMp4 } from './mp4.js';

const BITRATE = { '720p': 5_000_000, '1080p': 9_000_000 };
/** High, main and baseline profile of H.264, level 4.0. */
const CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028'];
const KEY_EVERY = FPS * 2;
const RECORDER_TYPES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];

/**
 * @param {{photos:Blob[], aspectRatio:string, resolution:string, durationS:number, motion:string,
 *   signal:AbortSignal, onProgress:(share:number) => void}} request
 * @returns {Promise<{blob:Blob, width:number, height:number, duration:number}>}
 */
export async function makeClip({ photos, aspectRatio, resolution, durationS, motion, signal, onProgress }) {
  const { width, height } = frameSize(aspectRatio, resolution);
  const { total, fade, each } = timeline(photos.length, durationS);
  const pictures = [];
  try {
    for (const photo of photos) {
      stopIf(signal);
      pictures.push(await fitted(photo, { width, height }));
    }
    const canvas = canvasOf(width, height);
    const context = canvas.getContext('2d', { alpha: false });
    context.imageSmoothingQuality = 'high';
    const paint = (frame) => {
      const step = each - fade;
      const index = Math.min(pictures.length - 1, Math.floor(frame / step));
      const inside = frame - index * step;
      const shot = (at, local, opacity) => {
        context.globalAlpha = opacity;
        look(context, pictures[at], { move: moveOf(motion, at), local, frames: each, isAlone: pictures.length === 1 });
      };
      // The previous photo is still leaving while this one appears.
      if (index > 0 && inside < fade) {
        shot(index - 1, inside + step, 1);
        shot(index, inside, inside / fade);
      } else shot(index, inside, 1);
    };
    const clip = { canvas, paint, total, width, height, bitrate: BITRATE[resolution] ?? BITRATE['720p'], signal, onProgress };
    const blob = (await encode(clip)) ?? (await record(clip));
    return { blob, width, height, duration: total / FPS };
  } finally {
    // Safari frees the memory of a canvas only when it has no size.
    for (const picture of pictures) picture.width = picture.height = 0;
  }
}

/** One picture of exactly the size of the frame; a photo of another shape stands over its own blurred copy. */
async function fitted(photo, { width, height }) {
  const source = await decode(photo).catch((cause) => {
    throw new AppError('validation', { cause, message: 'Браузер не смог открыть одно из фото. Возьмите другое.' });
  });
  const image = source.image ?? source;
  const canvas = canvasOf(width, height);
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.fillStyle = '#fff'; // behind transparent places
  context.fillRect(0, 0, width, height);
  const place = (target, scale) => {
    const [w, h] = [source.width * scale, source.height * scale];
    target.drawImage(image, (width - w) / 2, (height - h) * (h > height ? CROP_FROM_TOP : 0.5), w, h);
  };
  const cover = Math.max(width / source.width, height / source.height);
  if (keptByCrop(source, width / height) >= CROP_KEEPS_MIN) place(context, cover);
  else {
    place(context, cover);
    blur(canvas, context);
    context.fillStyle = 'rgb(0 0 0 / 0.12)';
    context.fillRect(0, 0, width, height);
    place(context, Math.min(width / source.width, height / source.height));
  }
  source.close?.();
  return canvas;
}

/** Safari has no blur filter on a canvas; making the picture tiny and big again in steps gives the same look. */
function blur(canvas, context) {
  const { width, height } = canvas;
  const sizes = [4, 12, 32].map((part) => canvasOf(Math.ceil(width / part), Math.ceil(height / part)));
  let from = canvas;
  for (const small of [...sizes, sizes[1], sizes[0]]) {
    const target = small.getContext('2d');
    target.imageSmoothingQuality = 'high';
    target.drawImage(from, 0, 0, small.width, small.height);
    from = small;
  }
  context.drawImage(from, 0, 0, width, height);
}

/** What the camera sees at one moment; the numbers are those of `camera` in motion.js. */
function look(context, picture, { move, local, frames, isAlone }) {
  const { width, height } = picture;
  const time = Math.min(local, frames - 1) / Math.max(1, frames - 1);
  const go = isAlone ? (1 - Math.cos(Math.PI * time)) / 2 : time;
  const travel = travelOf(frames);
  const { cut = travel, x = 0.5, y = 0.5 } = {
    zoom_in: { cut: travel * go },
    zoom_out: { cut: travel * (1 - go) },
    pan_left: { x: 1 - go },
    pan_right: { x: go },
    pan_up: { y: 1 - go },
    pan_down: { y: go },
  }[move];
  const scale = 1 / (1 - cut);
  context.setTransform(scale, 0, 0, scale, -width * cut * x * scale, -height * cut * y * scale);
  context.drawImage(picture, 0, 0);
}

/* The fast way: the video chip of the phone */

/** @returns {Promise<Blob|null>} null when this browser cannot do it */
async function encode({ canvas, paint, total, width, height, bitrate, signal, onProgress }) {
  if (!('VideoEncoder' in globalThis)) return null;
  const config = await supported({ width, height, bitrate, framerate: FPS, avc: { format: 'avc' } });
  if (!config) return null;
  const samples = [];
  let about = null;
  let problem = null;
  const encoder = new VideoEncoder({
    output: (chunk, metadata) => {
      about ??= metadata?.decoderConfig ?? null;
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, key: chunk.type === 'key', frame: Math.round((chunk.timestamp * FPS) / 1e6) });
    },
    error: (error) => (problem = error),
  });
  try {
    encoder.configure(config);
    for (let frame = 0; frame < total && !problem; frame += 1) {
      stopIf(signal);
      paint(frame);
      const picture = new VideoFrame(canvas, { timestamp: Math.round((frame * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      encoder.encode(picture, { keyFrame: frame % KEY_EVERY === 0 });
      picture.close();
      if (frame % 5 === 0) {
        onProgress(frame / total);
        await breath();
      }
      while (encoder.encodeQueueSize > 6 && !problem) await breath(8);
    }
    if (!problem) await encoder.flush();
  } catch (error) {
    if (signal.aborted) throw error;
    problem = error;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  stopIf(signal);
  if (problem || !about?.description || samples.length !== total) {
    console.warn('The video chip did not work, the slower way is used', problem);
    return null;
  }
  const { description } = about;
  const avcC = ArrayBuffer.isView(description) ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength) : new Uint8Array(description);
  return writeMp4({ width, height, fps: FPS, avcC, colorSpace: about.colorSpace, samples });
}

async function supported(common) {
  for (const codec of CODECS) {
    const answer = await VideoEncoder.isConfigSupported({ codec, ...common }).catch(() => null);
    if (answer?.supported) return { codec, ...common };
  }
  return null;
}

/* The slow way: the browser films the canvas, so it takes as long as the clip */

async function record({ canvas, paint, total, bitrate, signal, onProgress }) {
  const mimeType = 'MediaRecorder' in globalThis && canvas.captureStream && RECORDER_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
  if (!mimeType) throw new AppError('ai_failed', { message: 'Этот браузер не умеет собирать ролики. Обновите его или откройте сайт в Chrome или Safari.' });
  paint(0);
  const stream = canvas.captureStream(FPS);
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate });
  const pieces = [];
  recorder.ondataavailable = ({ data }) => data.size && pieces.push(data);
  const ended = new Promise((resolve, reject) => {
    recorder.onstop = resolve;
    recorder.onerror = ({ error }) => reject(new AppError('ai_failed', { cause: error, message: 'Не получилось собрать ролик. Попробуйте ещё раз.' }));
  });
  ended.catch(() => {});
  try {
    recorder.start(500);
    let shown = 0;
    let last = performance.now();
    for (let passed = 0; passed < total; ) {
      stopIf(signal);
      await breath(1000 / FPS / 2);
      const now = performance.now();
      // In a hidden tab the browser almost stops the clock, so filming waits too.
      if (document.hidden) {
        if (recorder.state === 'recording') recorder.pause();
        last = now;
        continue;
      }
      if (recorder.state === 'paused') recorder.resume();
      passed += ((now - last) * FPS) / 1000;
      last = now;
      const frame = Math.min(total - 1, Math.floor(passed));
      if (frame === shown) continue;
      paint(frame);
      shown = frame;
      if (frame % 5 === 0) onProgress(frame / total);
    }
    recorder.stop();
    await ended;
  } finally {
    if (recorder.state !== 'inactive') recorder.stop();
    for (const track of stream.getTracks()) track.stop();
  }
  return new Blob(pieces, { type: mimeType.split(';')[0] });
}

/* Small things */

function canvasOf(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function stopIf(signal) {
  if (signal.aborted) throw new AppError('cancelled', { cause: signal.reason });
}

/** Lets the page answer to touches. */
const breath = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
