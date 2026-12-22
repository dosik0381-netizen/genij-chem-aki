/** Draws a story film: pictures with a slow camera and hard cuts, a big title, subtitles; `clip.js` makes a file of it. */
import { FPS, frameSize } from '../../server/ai/free/motion.js';
import { canvasOf, filmOf, fitted, look } from './clip.js';

const MOVES = ['zoom_in', 'zoom_out', 'pan_right', 'pan_up'];
const TRAVEL = 0.13;
const FONT = 'Onest, system-ui, sans-serif';
/** Sizes for a frame 720 wide. Below 235 stand the buttons of TikTok, Reels and Shorts. */
const SUBTITLE = { size: 40, weight: 700, line: 52, bottom: 1280 - 235 };
const TITLE = { size: 68, weight: 800, line: 80, top: 250 };
const WIDE = 620;
const BASE = 720;
const BITRATE = 5_000_000;
const TITLE_S = 3;

/**
 * @param {{photos:Blob[], plan:{duration:number, scenes:{from:number, to:number, title:string}[], subtitles:{from:number, to:number, text:string}[]},
 *   sound:{samples:Float32Array, rate:number}, subtitles:boolean, signal:AbortSignal, onProgress:(share:number) => void}} film
 */
export async function makeFilm({ photos, plan, sound, subtitles, signal, onProgress }) {
  const { width, height } = frameSize('9:16', '720p');
  await loadFont([...plan.subtitles.map(({ text }) => text), ...plan.scenes.map(({ title }) => bigLetters(title))].join(''));
  const canvas = canvasOf(width, height);
  const context = canvas.getContext('2d', { alpha: false });
  context.imageSmoothingQuality = 'high';
  const total = Math.round(plan.duration * FPS);
  const starts = plan.scenes.map(({ from }) => Math.round(from * FPS));
  const pictures = [];
  try {
    for (const photo of photos) pictures.push(await fitted(photo, { width, height }));
    const paint = (frame) => {
      const time = frame / FPS;
      const index = starts.findLastIndex((start) => start <= frame);
      const scene = plan.scenes[index];
      const frames = (starts[index + 1] ?? total) - starts[index];
      context.globalAlpha = 1;
      look(context, pictures[index], { move: MOVES[index % MOVES.length], local: frame - starts[index], frames, isAlone: false, travel: TRAVEL });
      context.setTransform(width / BASE, 0, 0, width / BASE, 0, 0);
      if (scene.title) {
        const until = Math.min(scene.to, scene.from + TITLE_S);
        context.globalAlpha = fade(time, scene.from + 0.1, until, 0.3);
        write(context, bigLetters(scene.title), { ...TITLE, y: TITLE.top });
      }
      const words = subtitles && plan.subtitles.find(({ from, to }) => time >= from && time < to);
      if (words) {
        context.globalAlpha = 1;
        write(context, words.text, { ...SUBTITLE, end: SUBTITLE.bottom });
      }
      const end = fade(time, -1, plan.duration, 0.9);
      if (end < 1) {
        context.globalAlpha = 1 - end;
        context.fillStyle = '#000';
        context.fillRect(0, 0, BASE, (BASE * height) / width);
      }
    };
    const blob = await filmOf({ canvas, paint, total, width, height, bitrate: BITRATE, sound, signal, onProgress });
    return { blob, width, height, duration: total / FPS };
  } finally {
    for (const picture of pictures) picture.width = picture.height = 0;
  }
}

const bigLetters = (title) => title.toLocaleUpperCase('kk');

/** 0 … 1: appears after `from`, is gone at `to`. */
const fade = (time, from, to, length) => Math.max(0, Math.min(1, (time - from) / length, (to - time) / length));

/** A canvas does not wait for a font. The text tells which parts of it are needed: Kazakh letters lie in their own file. */
async function loadFont(text) {
  const wanted = [SUBTITLE, TITLE].map(({ weight, size }) => document.fonts.load(`${weight} ${size}px Onest`, text || 'А'));
  await Promise.all(wanted).catch((error) => console.warn('The font of the subtitles did not load', error));
}

function write(context, text, { size, weight, line, y, end }) {
  context.font = `${weight} ${size}px ${FONT}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const lines = wrap(context, text);
  // One very long word becomes smaller instead of leaving the frame.
  const widest = Math.max(...lines.map((part) => context.measureText(part).width));
  if (widest > WIDE) context.font = `${weight} ${Math.floor((size * WIDE) / widest)}px ${FONT}`;
  const first = (y ?? end - lines.length * line) + line / 2;
  const each = (draw) => lines.forEach((part, index) => draw(part, BASE / 2, first + index * line));
  context.lineJoin = 'round';
  context.shadowColor = 'rgb(0 0 0 / 0.55)';
  context.shadowBlur = size / 3;
  context.lineWidth = size / 7;
  context.strokeStyle = 'rgb(0 0 0 / 0.75)';
  each((...place) => context.strokeText(...place));
  context.shadowColor = 'transparent';
  context.fillStyle = '#fff';
  each((...place) => context.fillText(...place));
}

function wrap(context, text) {
  const lines = [];
  for (const word of text.split(' ')) {
    const last = lines.at(-1);
    if (last && context.measureText(`${last} ${word}`).width <= WIDE) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}
