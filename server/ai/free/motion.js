/**
 * The ffmpeg recipe for "movement from photos": every photo is fitted to the
 * frame, a virtual camera moves over it, and photos melt into each other.
 * Pure functions, so the recipe can be tested without making a clip.
 */

export const FPS = 30;
const SHORT_SIDE = { '720p': 720, '1080p': 1080 };
const FADE_MAX_S = 0.8;
/** A hosting service may show dozens of processors to a small server; a thread for each would fill its memory. */
const THREADS = 4;

/** When cropping would leave less than this part of a photo, it is shown whole over its own blurred copy. */
export const CROP_KEEPS_MIN = 0.6;
/** Heads are usually above the middle. */
export const CROP_FROM_TOP = 0.4;

/** How far the camera goes: a longer clip moves further, but never so far that the picture falls apart. */
const TRAVEL_PER_S = 0.022;
const TRAVEL_MIN = 0.08;
const TRAVEL_MAX = 0.22;

/** For several photos "by itself" means that neighbours move differently. */
const AUTO = ['zoom_in', 'pan_right', 'zoom_out', 'pan_left', 'zoom_in', 'pan_up'];

/** @returns {{width:number, height:number}} even numbers, as H.264 needs */
export function frameSize(aspectRatio, resolution) {
  const [wide, high] = aspectRatio.split(':').map(Number);
  const short = SHORT_SIDE[resolution] ?? SHORT_SIDE['720p'];
  const even = (value) => Math.round(value / 2) * 2;
  return wide >= high ? { width: even((short * wide) / high), height: short } : { width: short, height: even((short * high) / wide) };
}

/** In frames: the whole clip, one cross-fade, one photo. */
export function timeline(count, durationS) {
  const total = Math.round(durationS * FPS);
  const fade = count > 1 ? Math.round(Math.min(FADE_MAX_S * FPS, (total / count) * 0.4)) : 0;
  return { total, fade, each: Math.ceil((total + (count - 1) * fade) / count) };
}

export const moveOf = (motion, index) => (motion === 'auto' ? AUTO[index % AUTO.length] : motion);

/** The part of the picture that the camera cuts away at most. */
export const travelOf = (frames) => Math.min(TRAVEL_MAX, Math.max(TRAVEL_MIN, (frames / FPS) * TRAVEL_PER_S));

/**
 * @param {{photos:{path:string, mime:string, width:number|null, height:number|null}[], width:number, height:number,
 *   durationS:number, motion?:string, output:string}} clip
 * @returns {string[]} ffmpeg arguments
 */
export function motionArguments({ photos, width, height, durationS, motion = 'auto', output }) {
  const count = photos.length;
  const { total, fade, each } = timeline(count, durationS);
  const frame = { width, height };

  const steps = photos.flatMap((photo, index) => {
    const move = moveOf(motion, index);
    return [...fitted(photo, index, frame), `[fit${index}]${still(each)},${camera(move, each, count === 1)}[shot${index}]`];
  });
  let last = 'shot0';
  for (let index = 1; index < count; index += 1) {
    const offset = (index * (each - fade)) / FPS;
    steps.push(`[${last}][shot${index}]xfade=transition=fade:duration=${seconds(fade / FPS)}:offset=${seconds(offset)}[mix${index}]`);
    last = `mix${index}`;
  }
  steps.push(`[${last}]format=yuv420p[clip]`);

  return [
    ...photos.flatMap(({ path }) => ['-i', path]),
    ...['-filter_complex_threads', String(THREADS), '-filter_complex', steps.join(';'), '-map', '[clip]', '-frames:v', String(total), '-r', String(FPS), '-an'],
    ...['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-threads', String(THREADS), '-x264-params', 'rc-lookahead=15', '-pix_fmt', 'yuv420p'],
    ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'],
    ...['-map_metadata', '-1', '-movflags', '+faststart', '-f', 'mp4', '-y', output],
  ];
}

/** One picture of exactly the size of the frame. */
function fitted(photo, index, { width, height }) {
  const size = `${width}:${height}`;
  const finish = `setsar=1,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[fit${index}]`;
  const cover = `scale=${size}:force_original_aspect_ratio=increase:flags=lanczos,crop=${size}:(iw-ow)/2:(ih-oh)*${CROP_FROM_TOP}`;
  const solid = onWhite(photo, index);
  if (keptByCrop(photo, width / height) >= CROP_KEEPS_MIN) return [...solid.steps, `[${solid.name}]${cover},${finish}`];
  const blur = Math.round(Math.min(width, height) / 30);
  return [
    ...solid.steps,
    `[${solid.name}]split[back${index}][front${index}]`,
    `[back${index}]${cover},gblur=sigma=${blur},eq=brightness=-0.08[soft${index}]`,
    `[front${index}]scale=${size}:force_original_aspect_ratio=decrease:flags=lanczos[whole${index}]`,
    `[soft${index}][whole${index}]overlay=(W-w)/2:(H-h)/2:format=gbrp,${finish}`,
  ];
}

/** Without this step a cut-out object would get back the background that was removed. */
function onWhite({ mime, width, height }, index) {
  if (mime === 'image/jpeg' || !width || !height) return { steps: [`[${index}:v]format=rgb24[solid${index}]`], name: `solid${index}` };
  return {
    steps: [
      `color=white:size=${width}x${height}:rate=1:duration=1,format=rgb24[white${index}]`,
      `[${index}:v]format=rgba[clear${index}]`,
      `[white${index}][clear${index}]overlay=format=gbrp:shortest=1,format=rgb24[solid${index}]`,
    ],
    name: `solid${index}`,
  };
}

export function keptByCrop({ width, height }, frameRatio) {
  if (!width || !height) return 1;
  const ratio = width / height;
  return Math.min(ratio / frameRatio, frameRatio / ratio);
}

/** The picture is decoded once and repeated from memory. */
const still = (frames) => `loop=loop=${frames - 1}:size=1:start=0,trim=end_frame=${frames},settb=1/${FPS},setpts=N,fps=${FPS}`;

/**
 * The part of the picture seen by the camera, as four corners. `perspective`
 * reads between the pixels; `zoompan` and `crop` jump from pixel to pixel and
 * slow movement trembles.
 */
function camera(move, frames, isAlone) {
  const travel = travelOf(frames);
  const time = `(min(on,${frames - 1})/${Math.max(1, frames - 1)})`;
  // A single photo starts and stops softly; in a row of photos the movement is even, the fades hide its ends.
  const go = isAlone ? `((1-cos(PI*${time}))/2)` : time;
  const margin = {
    zoom_in: { cut: `(${travel}*${go})`, x: '0.5', y: '0.5' },
    zoom_out: { cut: `(${travel}*(1-${go}))`, x: '0.5', y: '0.5' },
    pan_left: { cut: `${travel}`, x: `(1-${go})`, y: '0.5' },
    pan_right: { cut: `${travel}`, x: go, y: '0.5' },
    pan_up: { cut: `${travel}`, x: '0.5', y: `(1-${go})` },
    pan_down: { cut: `${travel}`, x: '0.5', y: go },
  }[move];
  const left = `W*${margin.cut}*${margin.x}`;
  const top = `H*${margin.cut}*${margin.y}`;
  const right = `${left}+W*(1-${margin.cut})`;
  const bottom = `${top}+H*(1-${margin.cut})`;
  const corners = [left, top, right, top, left, bottom, right, bottom].map((value) => `'${value}'`).join(':');
  return `perspective=${corners}:interpolation=linear:sense=source:eval=frame`;
}

const seconds = (value) => value.toFixed(4);
