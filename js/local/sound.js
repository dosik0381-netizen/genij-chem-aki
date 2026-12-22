/**
 * The sound of a story film, counted sample by sample: the voice, and quiet
 * music that is made here and belongs to nobody. No browser functions, so it
 * runs in a worker and in tests.
 */
export const SOUND_RATE = 48_000;
/** Half the rate is plenty for soft low music and twice as fast. */
const MUSIC_RATE = SOUND_RATE / 2;
const QUIET = 0.01;

/** Cuts silence at both ends of a sentence; the pauses between sentences are ours. */
export function trimSilence(samples, rate) {
  let from = 0;
  let to = samples.length - 1;
  while (from < to && Math.abs(samples[from]) < QUIET) from += 1;
  while (to > from && Math.abs(samples[to]) < QUIET) to -= 1;
  return samples.slice(Math.max(0, from - Math.round(rate * 0.014)), to + Math.round(rate * 0.07));
}

const REACH = 8;
const FINE = 256;
let table = null;
/** The usual windowed sinc; the voice is at 16 or 22 kHz, so going up needs no other filter. */
function sinc(distance) {
  table ??= Float32Array.from({ length: REACH * FINE + 2 }, (_, index) => {
    const x = index / FINE;
    if (x === 0) return 1;
    if (x >= REACH) return 0;
    return (Math.sin(Math.PI * x) / (Math.PI * x)) * (0.5 + 0.5 * Math.cos((Math.PI * x) / REACH));
  });
  return table[Math.round(Math.abs(distance) * FINE)] ?? 0;
}

function addResampled(target, start, source, rate) {
  const step = rate / SOUND_RATE;
  const count = Math.min(target.length - start, Math.floor(source.length / step));
  for (let index = 0; index < count; index += 1) {
    const at = index * step;
    const middle = Math.floor(at);
    let sum = 0;
    for (let near = Math.max(0, middle - REACH + 1); near <= Math.min(source.length - 1, middle + REACH); near += 1) sum += source[near] * sinc(at - near);
    target[start + index] += sum;
  }
}

const loudest = (samples) => samples.reduce((most, value) => Math.max(most, Math.abs(value)), 0);

/**
 * @param {{duration:number, voice:{at:number, samples:Float32Array, rate:number}[], music:boolean, turnAt:number}} film
 *   seconds; turnAt = when the music becomes bright, usually the last scenes
 * @returns {Float32Array} one channel, 48 kHz
 */
export function mixSound({ duration, voice, music, turnAt }) {
  const sound = new Float32Array(Math.round(duration * SOUND_RATE));
  for (const { at, samples, rate } of voice) addResampled(sound, Math.round(at * SOUND_RATE), samples, rate);
  const level = 0.85 / (loudest(sound) || 1);
  for (let index = 0; index < sound.length; index += 1) sound[index] *= level;
  if (music) {
    const notes = composeMusic(duration, turnAt);
    // The music steps back while somebody speaks.
    const volume = new Float32Array(notes.length);
    let heard = 0;
    for (let index = 0; index < notes.length; index += 1) {
      const now = Math.abs(sound[index * 2] ?? 0);
      heard += (now - heard) * (now > heard ? 0.0008 : 0.00008);
      volume[index] = 1 - 0.5 * Math.min(1, heard / 0.05);
    }
    for (let index = 0; index < sound.length; index += 1) {
      const [here, next] = [index >> 1, Math.min(notes.length - 1, (index >> 1) + 1)];
      const share = (index & 1) / 2;
      sound[index] += (notes[here] * (1 - share) + notes[next] * share) * volume[here];
    }
  }
  const top = 0.95 / Math.max(0.95, loudest(sound));
  for (let index = 0; index < sound.length; index += 1) sound[index] *= top;
  return sound;
}

const DARK = [[110, 164.8, 220, 261.6], [87.3, 130.8, 174.6, 220], [73.4, 146.8, 174.6, 220], [82.4, 123.5, 164.8, 196]];
const BRIGHT = [[87.3, 130.8, 220, 261.6], [98, 146.8, 196, 246.9], [130.8, 196, 261.6, 329.6]];
const CHORD_S = 5.2;
const SOFT_S = 1.5;
const BEAT_S = 1.3;

/** Slow minor chords that turn major at the end, a low pulse and a little air. */
export function composeMusic(duration, turnAt) {
  const total = Math.ceil(duration * MUSIC_RATE);
  const notes = new Float32Array(total);
  for (let from = 0, count = 0, bright = 0; from < duration; count += 1) {
    const isBright = from >= turnAt;
    const chord = isBright ? BRIGHT[Math.min(BRIGHT.length - 1, bright)] : DARK[count % DARK.length];
    if (isBright) bright += 1;
    const length = !isBright && turnAt - from < CHORD_S + 1.8 ? turnAt - from : CHORD_S;
    addChord(notes, chord, from, from + length);
    from += length;
  }
  let air = 0;
  let seed = 7;
  for (let index = 0; index < total; index += 1) {
    const time = index / MUSIC_RATE;
    const beat = time % BEAT_S;
    if (time < turnAt && beat < 0.8) notes[index] += 0.1 * Math.sin(2 * Math.PI * (48 + 30 * Math.exp(-beat * 25)) * beat) * Math.exp(-beat * 6);
    seed = (seed * 16807) % 2147483647;
    air += (seed / 1073741823.5 - 1 - air) * 0.06;
    notes[index] = (notes[index] + 0.02 * air) * Math.min(1, time / 0.5, Math.max(0, (duration - time) / SOFT_S));
  }
  return notes;
}

function addChord(notes, chord, from, to) {
  const first = Math.round(from * MUSIC_RATE);
  const last = Math.min(notes.length, Math.round((to + SOFT_S) * MUSIC_RATE));
  for (const pitch of chord) {
    // Two almost equal tones an octave higher make the sound alive.
    const [low, high] = [(2 * Math.PI * pitch) / MUSIC_RATE, (4 * Math.PI * pitch * 1.002) / MUSIC_RATE];
    for (let index = first; index < last; index += 1) {
      const time = index / MUSIC_RATE;
      const loud = Math.min(1, (time - from) / SOFT_S) * Math.min(1, (to + SOFT_S - time) / SOFT_S);
      notes[index] += 0.035 * loud * (Math.sin(low * index + Math.sin(time * 0.7 + pitch)) + 0.35 * Math.sin(high * index));
    }
  }
}
