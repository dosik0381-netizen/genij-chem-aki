/**
 * Understands short Russian requests by their words: what to do, in which
 * format, how many, how long. No network and no guessing beyond these rules.
 */
import { FREE, LIMITS } from '../../../shared/options.js';

/** Letters around a word; `\b` does not know Russian. */
const word = (pattern) => new RegExp(`(?<![а-яa-z0-9])(?:${pattern})`, 'i');

/** Checked from top to bottom; the first match wins. */
const INTENTS = [
  ['remember', /^(запомни|запиши|учти)(?![а-я])/],
  ['forget', /^(забудь|больше не помни)/],
  ['extend', word('продли|продолжи')],
  ['animate', word('оживи|анимируй|приведи в движение|добавь движени')],
  ['video', word('видео|ролик|клип(?!арт)|рилс|reels|слайд-?шоу|мультик|сними(?!м)')],
  ['upscale', word('увеличь|увеличить|апскейл|улучши качество')],
  ['cutout', word('(?:убери|удали|убрать|вырежи|прозрачн)[а-я]*(?:\\s+\\S+)?\\s+фон')],
  ['edit', word('измени|поменяй|замени|перекрась|дорисуй|исправь|отредактируй|ретуш|убери|удали|вырежи')],
  ['variant', /^(?:а\s+)?(?:сделай(?:те)?\s+|покажи(?:те)?\s+|давай\s+)?(?:еще(?:\s+(?:раз|один|одн[ую]|\d))?|другой|новый|повтори|похож[а-я]+)(?:\s+(?:такой|такую)(?:\s+же)?)?(?:\s+вариант[а-я]*)?[\s.!]*$/],
  ['image', word('фото|картин|рису|нарис|изобрази|портрет|логотип|открытк|плакат|постер|афиш|аватар|обложк|баннер|стикер|иллюстрац|кадр|сдела|созда|придума|покажи|хочу')],
];

const QUESTION = /\?\s*$|^(?:как|что|почему|зачем|кто|когда|где|сколько|какой|какая|какие|можно ли|ты|вы|умеешь|помоги|помощь)(?![а-я])/;
const GREETING = /^(?:привет|здравствуй|добр(?:ый|ое|ого)|хай|салют|hello|hi)(?![а-яa-z])/;
const THANKS = /^(?:спасибо|благодар|супер|отлично|класс|круто|ок|окей|хорошо|понятно|ясно)(?![а-я]{3})/;

/**
 * @param {string} text
 * @returns {string|null} remember, forget, animate, video, upscale, cutout, extend, edit, variant, image,
 *   greeting, thanks, question, or null when nothing matches
 */
export function findIntent(text) {
  const words = normalize(text);
  const isQuestion = QUESTION.test(words);
  const found = INTENTS.find(([, pattern]) => pattern.test(words))?.[0];
  if (!found && words.split(/\s+/).length <= 3) {
    if (GREETING.test(words)) return 'greeting';
    if (THANKS.test(words)) return 'thanks';
  }
  // "Можешь нарисовать кота?" is a request, "Какие фото ты умеешь делать?" is a question.
  const isPoliteRequest = /^(?:(?:ты|вы)\s+)?(?:можешь|можете|сможешь|сможете|а можно|можно)(?![а-я])/.test(words);
  if (isQuestion && !isPoliteRequest) return 'question';
  return found ?? null;
}

const FORMATS = [
  ['9:16', word('вертикальн|сторис|stories|рилс|reels|тикток|tiktok|шортс|shorts|для телефона|на заставку телефона')],
  ['16:9', word('горизонтальн|широкоэкранн|широкий формат|ютуб|youtube|на рабочий стол|для экрана|обложк[а-я]* канала')],
  ['1:1', word('квадрат|аватар')],
  ['3:4', word('карточк[а-я]* товара|портретн[а-я]* формат')],
  ['2:3', word('плакат|постер|афиш')],
];
const WRITTEN_FORMAT = /(?<!\d)(\d{1,2})\s*(?::|x|х|на)\s*(\d{1,2})(?!\d)/i;
const NUMBERS = { один: 1, одну: 1, одно: 1, два: 2, две: 2, пару: 2, три: 3, четыре: 4 };
const COUNT = /(?<![а-яa-z0-9:.,])(\d{1,2}|один|одну|одно|два|две|пару|три|четыре)\s+(?:\S+\s+)?(?:фото|фотк|картин|вариант|изображени|рисун|штук|кадр)[а-яa-z]*/i;
const SECONDS = /(?<!\d)(\d{1,3})(?:\s*-?\s*(?:х|ти|и))?\s*-?\s*(?:секунд|сек|с(?![а-яa-z])|s(?![a-z]))[а-я]*/i;
const MOTIONS = [
  ['zoom_out', word('отдал|отъезж|удаляй')],
  ['zoom_in', word('приближ|приблиз|наезж|наезд')],
  ['pan_left', word('влево|налево')],
  ['pan_right', word('вправо|направо')],
  ['pan_up', word('вверх|наверх|снизу вверх')],
  ['pan_down', word('вниз|сверху вниз')],
];

/** @returns {{aspectRatio?:string, count?:number, durationS?:number, resolution?:string, motion?:string}} only what was said */
export function findSettings(text) {
  const words = normalize(text);
  const said = {};
  const written = WRITTEN_FORMAT.exec(words);
  const ratio = written && `${written[1]}:${written[2]}`;
  const aspectRatio = FREE.imageAspects.includes(ratio) ? ratio : FORMATS.find(([, pattern]) => pattern.test(words))?.[0];
  if (aspectRatio) said.aspectRatio = aspectRatio;
  const count = COUNT.exec(words)?.[1];
  const amount = NUMBERS[count] ?? Number(count);
  if (amount >= 1) said.count = Math.min(LIMITS.imageCountMax, amount);
  const seconds = Number(SECONDS.exec(words)?.[1]);
  if (seconds) said.durationS = Math.min(FREE.videoDuration.max, Math.max(FREE.videoDuration.min, seconds));
  if (/1080|full\s*hd|фулл?\s*хд/.test(words)) said.resolution = '1080p';
  const motion = MOTIONS.find(([, pattern]) => pattern.test(words))?.[0];
  if (motion) said.motion = motion;
  return said;
}

const OPENING = /^(?:(?:привет|пожалуйста|а|ну|и|мне|нам|можешь|можете|сможешь|ты|вы|можно|хочу|хотел[а-я]*(?:\s+бы)?|нужн[а-я]+|надо|нарисуй(?:те)?|нарисовать|рисуй|изобрази(?:те)?|сделай(?:те)?|сделать|создай(?:те)?|создать|придумай(?:те)?|покажи(?:те)?|сними(?:те)?|сгенерируй(?:те)?|фото|фотку|фотографи[юия]|картинк[уаи]|изображение|рисунок|видео|ролик|клип)(?![а-яёa-z])[\s,:-]*)+/i;
const SETTING_WORDS = [
  /(?<![а-яё])(?:в\s+)?(?:формат[а-яё]*\s+)?(?<!\d)\d{1,2}\s*(?::|x|х)\s*\d{1,2}(?!\d)/gi,
  /(?<![а-яё])(?:на|длиной(?:\s+в)?)?\s*(?<!\d)\d{1,3}\s*(?:секунд[а-яё]*|сек(?![а-яё])|с(?![а-яё]))/gi,
  /(?<![а-яё\d])(?:в\s+)?(?:\d|двух|тр[её]х|четыр[её]х|два|три|четыре)\s+вариант[а-яё]*/gi,
];

/** The description without "нарисуй мне" and without the settings that travel separately. */
export function description(text) {
  const plain = SETTING_WORDS.reduce((rest, pattern) => rest.replace(pattern, ' '), text)
    .replace(/^\s*(?:\d|два|две|три|четыре|пару)\s+(?=фото|картин|изображен)/i, '')
    .replace(OPENING, '')
    .replace(/^(?:\d|два|две|три|четыре|пару)\s+(?:фото|картин|изображен)[а-яё]*\s*/i, '')
    .replace(/^(?:про|с\s+изображением)(?=\s)\s*/i, '')
    .replace(/\s+([,.!?])/g, '$1')
    .replace(/([,;])(?:\s*[,;])+/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,;:.-]+|[\s,;:?-]+$/g, '');
  return plain;
}

export function titleOf(text) {
  const clean = text.replace(/[.!?…]+$/, '').split(/\s+/).slice(0, 6).join(' ').replace(/[,;:-]+$/, '');
  return capitalize(clean).slice(0, 80);
}

export function noteFrom(text) {
  const note = capitalize(text.replace(/^\S+[\s,:-]*(?:что(?=\s)\s*)?/i, '').trim());
  return { text: note, kind: /(?<![а-яё])(?:всегда|никогда|нельзя|не)(?![а-яё])/i.test(note) ? 'rule' : 'preference' };
}

function capitalize(text) {
  return text ? text[0].toLocaleUpperCase('ru') + text.slice(1) : '';
}

function normalize(text) {
  return text.toLocaleLowerCase('ru').replaceAll('ё', 'е').trim();
}

const STORY_COMMAND = new RegExp(
  [
    /(?:(?:сделай|создай|собери|сними|напиши)(?:те)?\s+)?(?:мне\s+)?(?:историю|история|озвучк[ауи]|(?:видео|ролик|клип|видеоролик)\s+с\s+(?:озвучкой|голосом)|озвуч(?:ь|и|ить)(?:\s+(?:текст|историю))?)/,
    /(?:тарих|озвучка|әңгіме)(?:\s+(?:жаса|құрастыр)[а-яәғқңөұүһі]*)?/,
    /(?:озвучкамен|дауыспен)\s+(?:видео|ролик)(?:\s+жаса[а-яәғқңөұүһі]*)?/,
  ]
    .map(({ source }) => source)
    .join('|')
    .replace(/^/, '^\\s*(?:')
    .concat(')(?:\\s*[:\\n—–-]\\s*|\\s*$)'),
  'iu',
);

/** «Сделай историю про море»: there is a wish but no text to read aloud. */
const STORY_WISH = /^\s*(?:сделай|создай|собери|сними|напиши|придумай)(?:те)?\s+(?:мне\s+)?историю(?![а-яё])/iu;

/** «Сделай историю: …», «ролик с озвучкой: …», «тарих: …». @returns {string|null} the text of the story; '' = asked without a text */
export function storyFrom(text) {
  const found = STORY_COMMAND.exec(text);
  if (found) return text.slice(found[0].length).trim();
  return STORY_WISH.test(text) ? '' : null;
}
