/**
 * Work with pictures and videos inside the browser: the server has no image
 * library, so photos are redrawn, previews are made and frames are taken here.
 */
import { LIMITS } from '../shared/options.js';

const PREVIEW_SIDE = 640;
const VIDEO_WAIT_MS = 20_000;
const IMAGE_NAMES = /\.(jpe?g|png|webp|heic|heif|gif|avif|bmp)$/i;
const VIDEO_NAMES = /\.(mp4|m4v|mov|webm)$/i;

/** 'image' | 'video' | null */
export function fileKind(file) {
  if (file.type.startsWith('image/') || IMAGE_NAMES.test(file.name ?? '')) return 'image';
  if (file.type.startsWith('video/') || VIDEO_NAMES.test(file.name ?? '')) return 'video';
  return null;
}

/**
 * Redraw a photo before upload: no larger than the limit, turned the right way
 * up, without location data. PNG stays PNG only when it is really transparent.
 * @param {Blob} file
 * @returns {Promise<{blob:Blob, width:number, height:number}>}
 */
export async function preparePhoto(file, maxSide = LIMITS.uploadMaxSide) {
  const source = await decode(file);
  const size = fit(source, maxSide);
  const canvas = draw(source, size);
  release(source);
  if (file.type !== 'image/jpeg' && hasTransparency(canvas)) {
    const png = await toBlob(canvas, 'image/png');
    if (png.size <= LIMITS.uploadImageMaxBytes) return { blob: png, ...size };
    const webp = await toBlob(canvas, 'image/webp', 0.95);
    if (webp.type === 'image/webp') return { blob: webp, ...size };
  }
  return { blob: await toBlob(onWhite(canvas), 'image/jpeg', 0.92), ...size };
}

/** Small preview of a picture. `source` is a Blob or an address of our own file. */
export async function photoPreview(source) {
  const image = await decode(source);
  const preview = await smallBlob(draw(image, fit(image, PREVIEW_SIDE)));
  const result = { blob: preview, width: image.width, height: image.height };
  release(image);
  return result;
}

/** Facts about a video and a poster frame. The poster is null if the browser cannot show the file. */
export async function videoPreview(source) {
  const video = await openVideo(source);
  try {
    await seek(video, Math.min(0.5, video.duration / 3 || 0));
    const size = { width: video.videoWidth, height: video.videoHeight };
    const poster = size.width ? await smallBlob(draw(video, fit(size, PREVIEW_SIDE))) : null;
    return { blob: poster, ...size, duration: Number.isFinite(video.duration) ? Math.round(video.duration * 100) / 100 : undefined };
  } finally {
    closeVideo(video);
  }
}

/** The picture that a player shows right now, at full size. */
export async function frameOf(video) {
  const size = { width: video.videoWidth, height: video.videoHeight };
  return { blob: await toBlob(draw(video, size), 'image/jpeg', 0.95), ...size };
}

/** Load a picture so that it can be drawn on a canvas. */
export async function decode(source) {
  if (source instanceof Blob && 'createImageBitmap' in globalThis) {
    try {
      return await createImageBitmap(source, { imageOrientation: 'from-image' });
    } catch {
      // Safari cannot do this for some formats that its <img> does support.
    }
  }
  const url = source instanceof Blob ? URL.createObjectURL(source) : source;
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { image, width: image.naturalWidth, height: image.naturalHeight };
  } catch {
    throw new Error('Браузер не смог открыть это фото. Сохраните его в формате JPG или PNG.');
  } finally {
    if (source instanceof Blob) URL.revokeObjectURL(url);
  }
}

export function toBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Не хватило памяти для обработки фото.'))), type, quality);
  });
}

export function draw(source, { width, height }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(source.image ?? source, 0, 0, width, height);
  return canvas;
}

export function fit({ width, height }, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

async function smallBlob(canvas) {
  const webp = await toBlob(canvas, 'image/webp', 0.82);
  // Browsers that cannot write WebP return a PNG, which is too heavy for a preview.
  return webp.type === 'image/webp' ? webp : toBlob(onWhite(canvas), 'image/jpeg', 0.8);
}

function hasTransparency(canvas) {
  const sample = draw(canvas, fit(canvas, 512));
  const { data } = sample.getContext('2d').getImageData(0, 0, sample.width, sample.height);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
}

/** JPEG has no transparency: without this, clear areas would turn black. */
function onWhite(canvas) {
  const context = canvas.getContext('2d');
  context.globalCompositeOperation = 'destination-over';
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

function release(source) {
  source.close?.();
}

async function openVideo(source) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  // Only an address made here is taken back: a file of the version without a server has one of its own.
  if (source instanceof Blob) video.dataset.own = '1';
  video.src = source instanceof Blob ? URL.createObjectURL(source) : source;
  video.load();
  try {
    await once(video, 'loadeddata');
    // Clips recorded in a browser do not know their length until they are read to the end.
    if (video.duration === Infinity) {
      video.currentTime = 1e7;
      await once(video, 'durationchange');
    }
    return video;
  } catch (error) {
    closeVideo(video);
    throw error;
  }
}

async function seek(video, time) {
  const done = once(video, 'seeked');
  video.currentTime = time;
  await done;
}

function closeVideo(video) {
  if (video.dataset.own) URL.revokeObjectURL(video.src);
  video.removeAttribute('src');
  video.load();
}

function once(video, name) {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      video.removeEventListener(name, done);
      video.removeEventListener('error', fail);
    };
    const done = () => (stop(), resolve());
    const fail = () => (stop(), reject(new Error('Браузер не смог открыть это видео.')));
    const timer = setTimeout(fail, VIDEO_WAIT_MS);
    video.addEventListener(name, done);
    video.addEventListener('error', fail);
  });
}
