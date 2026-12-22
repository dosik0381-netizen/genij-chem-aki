/**
 * Narrated story films of the version for a phone: how a text becomes scenes,
 * sentences and subtitles. Pure functions, used by the form, the chat and the work itself.
 */
export const STORY = {
  textMaxChars: 2000,
  scenesMax: 16,
  sceneMaxChars: 300,
  titleMaxChars: 40,
  pictureMaxChars: 400,
  /** Longer films are possible, but short ones are watched to the end. */
  goodDurationS: 60,
};

/**
 * Piper voices, see SPEC.md, section 10. `bytes` is the exact size of the model,
 * `loadMb` is everything that the first film with this voice loads, not compressed.
 * `slower` = how much slower than the voice speaks by itself. `charsPerS` only serves the estimate next to the form.
 */
export const VOICES = [
  { id: 'iseke', language: 'kk', label: 'Исеке', note: 'мужской', file: 'kk/kk_KZ/iseke/x_low/kk_KZ-iseke-x_low', bytes: 28_130_791, loadMb: 45, slower: 1.08, charsPerS: 13 },
  { id: 'raya', language: 'kk', label: 'Рая', note: 'женский', file: 'kk/kk_KZ/raya/x_low/kk_KZ-raya-x_low', bytes: 28_130_791, loadMb: 45, slower: 1.08, charsPerS: 14 },
  { id: 'issai', language: 'kk', label: 'ISSAI', note: 'чище, но тяжёлый', file: 'kk/kk_KZ/issai/high/kk_KZ-issai-high', bytes: 127_864_258, loadMb: 145, slower: 1.08, charsPerS: 14.5, heavy: true },
  { id: 'dmitri', language: 'ru', label: 'Дмитрий', note: 'мужской', file: 'ru/ru_RU/dmitri/medium/ru_RU-dmitri-medium', bytes: 63_201_294, loadMb: 90, slower: 1.2, charsPerS: 17.5 },
];
export const LANGUAGES = [
  { id: 'kk', label: 'Казахский' },
  { id: 'ru', label: 'Русский' },
];

const KAZAKH = /[әғқңөұүһі]/i;
/** Kazakh has letters that Russian does not have, and a story almost never goes without them. */
export const languageOf = (text) => (KAZAKH.test(text) ? 'kk' : 'ru');

/** The chosen voice if it speaks this language, otherwise the first one that does. */
export const voiceFor = (language, id) => VOICES.find((voice) => voice.id === id && voice.language === language) ?? VOICES.find((voice) => voice.language === language);

const clean = (text) => text.replace(/\s+/g, ' ').trim();

/** Cuts after . ! ? … when a space follows, so "3.5" stays whole. */
export function sentencesOf(text) {
  return clean(text)
    .split(/(?<=[.!?…]["»”)]*)\s+(?=\S)/)
    .map((part) => part.trim())
    .filter((part) => /[\p{L}\p{N}]/u.test(part));
}

const SHORT = 45;
const TOGETHER = 95;
const LONG = 170;

/** «Бір айдан кейін …», «Через три дня …»: such a beginning is worth big letters on the screen. */
const TIME_TITLES = [
  /^((?:[^\s,.]+\s+){1,2}(?:секунд|минут|сағат|күн|апта|ай|жыл|ғасыр)[а-яәғқңөұүһі]*\s+(?:кейін|өткен\s*соң|өткенде))(?![а-яәғқңөұүһі])/iu,
  /^((?:через|спустя)\s+(?:[^\s,.]+\s+){0,2}(?:секунд|минут|час|день|дня|дней|недел|месяц|год|лет|век|столети)[а-яё]*)/iu,
];
export function titleIn(text) {
  const found = TIME_TITLES.map((pattern) => pattern.exec(clean(text))?.[1]).find(Boolean) ?? '';
  return found.length <= STORY.titleMaxChars ? found : '';
}

/** A line of its own in capital letters is a title for what follows. */
const isTitle = (line) => line.length <= STORY.titleMaxChars && /\p{L}{2}/u.test(line) && line === line.toLocaleUpperCase('ru') && !/\p{Ll}/u.test(line);

/**
 * One or two short sentences become a scene; a new line always starts a new one.
 * @returns {{text:string, title:string}[]}
 */
export function splitScenes(text) {
  const scenes = [];
  let title = '';
  let mayJoin = false;
  // A pasted text can have a line break in the middle of a sentence.
  const lines = text.replace(/\r/g, '').replace(/([^.!?…:\n])[ \t]*\n(?=[ \t]*\p{Ll})/gu, '$1 ').split('\n');
  for (const line of lines.map(clean)) {
    mayJoin = false;
    if (!line) continue;
    if (isTitle(line)) {
      title = line.replace(/[.:!]+$/, '');
      continue;
    }
    for (const sentence of sentencesOf(line).flatMap(shorter)) {
      const last = scenes.at(-1);
      const joined = last && `${last.text} ${sentence}`;
      const own = titleIn(sentence);
      const single = last && sentencesOf(last.text).length === 1;
      if (mayJoin && !title && !own && single && joined.length <= TOGETHER && Math.min(last.text.length, sentence.length) <= SHORT) last.text = joined;
      else {
        scenes.push({ text: sentence, title: title || own });
        title = '';
      }
      mayJoin = true;
    }
  }
  return scenes;
}

/** A very long sentence would hold one picture too long, so it is cut at a comma near the middle. */
function shorter(sentence) {
  if (sentence.length <= LONG) return [sentence];
  const middle = sentence.length / 2;
  const cuts = [...sentence.matchAll(/[,;:–—]\s+/g)].map(({ index, 0: mark }) => index + mark.length);
  const spaces = [...sentence.matchAll(/\s+/g)].map(({ index }) => index + 1);
  const near = (places) => places.toSorted((a, b) => Math.abs(a - middle) - Math.abs(b - middle)).find((place) => place > sentence.length * 0.2 && place < sentence.length * 0.8);
  const at = near(cuts) ?? near(spaces);
  return at ? [sentence.slice(0, at), sentence.slice(at)].map(clean).flatMap(shorter) : [sentence];
}

const PIECE = 26;
const TAIL = 9;

/** Subtitles: a few words at a time, each as long as its share of the letters. */
export function subtitlesOf(sentence, from, duration) {
  const lines = [];
  for (const word of clean(sentence).split(' ')) {
    const last = lines.at(-1);
    if (last && `${last} ${word}`.length <= PIECE) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  if (lines.length > 1 && lines.at(-1).length < TAIL) lines.push(`${lines.splice(-2, 1)[0]} ${lines.pop()}`);
  const letters = lines.reduce((sum, line) => sum + line.length, 0);
  let at = from;
  return lines.map((line, index) => {
    const start = at;
    at = index === lines.length - 1 ? from + duration : at + (duration * line.length) / letters;
    return { from: start, to: at, text: line.replace(/[.,;:–—-]+$/, '').trim() };
  });
}

const LEAD_S = 0.2;
const GAP_S = 0.22;
const END_S = 1.6;

/**
 * Puts everything on one line of time, in seconds.
 * @param {{title?:string, sentences:{text:string, duration:number}[]}[]} scenes with the real length of the voice
 */
export function planFilm(scenes) {
  let at = 0;
  const plan = { scenes: [], subtitles: [], voice: [] };
  for (const { title = '', sentences } of scenes) {
    const from = at;
    at += LEAD_S;
    for (const { text, duration } of sentences) {
      plan.voice.push(at);
      plan.subtitles.push(...subtitlesOf(text, at, duration));
      at += duration + GAP_S;
    }
    plan.scenes.push({ from, to: at, title });
  }
  at += END_S;
  if (plan.scenes.length) plan.scenes.at(-1).to = at;
  return { ...plan, duration: at };
}

/** How long the film will be, before the voice exists. */
export function guessDuration(scenes, voice) {
  const estimate = ({ text }) => sentencesOf(text).map((sentence) => ({ text: sentence, duration: sentence.length / voice.charsPerS }));
  return scenes.length ? planFilm(scenes.map((scene) => ({ sentences: estimate(scene) }))).duration : 0;
}

/** Ready stories. All of them are clearly made up. */
export const STORY_EXAMPLES = [
  {
    id: 'light',
    label: 'Жарықсыз қала',
    text: `Елестетіңізші. Бір түнде бүкіл қалада жарық сөнді.
Көшелер қараңғыға батты. Бағдаршамдар өшіп қалды.
Лифтілер тоқтады. Телефондардың қуаты бітуге айналды.
Үш күннен кейін көршілер шам жағып, бір дастарқанға жиналды.
Балалар телефонды ұмытып, аулада қайта ойнай бастады.
Қала үстінен көптен көрінбеген жұлдыздар көрінді.
Бір айдан кейін үйлердің төбесіне күн панельдері орнатылды.
Жарық қайтты. Ал адамдар бір-біріне жақын болуды үйренді.`,
  },
  {
    id: 'moon',
    label: 'Айдағы ауыл',
    text: `Елестетіңізші. Адамдар Айда алғашқы ауылды салды.
Үйлердің орнына мөлдір күмбездер тұр. Ішінде алма ағаштары гүлдеп тұр.
Таңертең балалар мектепке секіріп барады. Өйткені Айда бәрі жеңіл.
Кешке бәрі терезеге жиналады. Аспанда көк Жер жарқырап тұр.
Бір жылдан кейін бұл ауылда алғашқы той өтті.
Домбыра үні күмбездің астында алысқа естілді.
Үй қай жерде болса да, оны жылытатын адамдар.`,
  },
  {
    id: 'sea',
    label: 'Море вернулось',
    text: `Представьте. Однажды утром в пустыню вернулось море.
Старые корабли, которые стояли на песке, снова качаются на волнах.
Рыбаки не верят своим глазам. Они достают сети своих дедов.
Дети бегут к воде прямо в школьной форме и смеются.
Через месяц на берег прилетели тысячи птиц.
В посёлке открыли пекарню и маленькую школу у воды.
По вечерам старики рассказывают, как здесь был только песок.
Через год здесь прошёл первый праздник моря.
Люди берегут каждую каплю. Они помнят, как легко всё потерять.`,
  },
];
