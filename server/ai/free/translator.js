/**
 * Russian or Kazakh -> English for the free photo service, which understands
 * only English. MyMemory works without a key and gives one network address about
 * 5,000 characters a day, so finished translations are kept in memory.
 */
import { AppError } from '../../errors.js';
import { longFetch, named } from '../../../js/platform/http.js';

const USER_AGENT = 'self-hosted-photo-assistant/1.0 (Node.js server)';
/** MyMemory takes up to 500 bytes at once; a Cyrillic letter has two. */
const PART_MAX_BYTES = 480;
/** A single word is looked up in a dictionary with odd answers («кот» -> "course-cat"); a sentence is really translated. */
const FRAME = { ru: 'На фото: ', kk: 'Фотода: ', en: /^\s*(?:(?:in|on) (?:the|this) (?:photo(?:graph)?|picture|image)s?|(?:the|this) (?:photo|picture|image) shows|pictured|(?:photo(?:graph)?|picture|image)s?(?=\s*:))(?![a-z])\s*[:,]?\s*(?:there (?:is|are)\s+)?/i };
const LIMIT_MS = 15_000;
const CACHE_MAX = 500;

/** Cyrillic letters, also those that only Kazakh has. */
export const isRussian = (text) => /[а-яёәғқңөұүһі]/i.test(text);
const languageOf = (text) => (/[әғқңөұүһі]/i.test(text) ? 'kk' : 'ru');

const LATIN = Object.fromEntries(
  'а-a б-b в-v г-g д-d е-e ё-yo ж-zh з-z и-i й-y к-k л-l м-m н-n о-o п-p р-r с-s т-t у-u ф-f х-kh ц-ts ч-ch ш-sh щ-shch ъ- ы-y ь- э-e ю-yu я-ya'
    .split(' ')
    .map((pair) => pair.split('-')),
);

/** Names are written with Latin letters, not translated: «Лев» is a person here, not a lion. */
export const latinName = (name) =>
  name.replace(/[а-яё]/gi, (letter) => {
    const latin = LATIN[letter.toLowerCase()];
    return letter === letter.toLowerCase() ? latin : latin.charAt(0).toUpperCase() + latin.slice(1);
  });

export class Translator {
  #baseUrl;
  #cache;
  #wayOut;

  /** @param {{baseUrl:() => string, cache?:Map<string, string>, wayOut?:string}} options wayOut = what a person can do when it does not work */
  constructor({ baseUrl, cache = new Map(), wayOut = WAY_OUT }) {
    this.#baseUrl = baseUrl;
    this.#cache = cache;
    this.#wayOut = wayOut;
  }

  /** Throws when it cannot translate: a photo from Russian words would show something else. */
  async toEnglish(text, signal, language = languageOf(text)) {
    const parts = [];
    for (const part of split(text)) parts.push(isRussian(part) ? await this.#part(part, signal, language) : part);
    return parts.join(' ');
  }

  async #part(text, signal, language) {
    const known = this.#cache.get(text);
    if (known) return known;
    const english = await this.#ask(FRAME[language] + text, signal, language);
    const result = english.replace(FRAME.en, '').trim();
    if (!result || isRussian(result)) throw failed(new Error('The translation is empty or not in English'), this.#wayOut);
    if (this.#cache.size >= CACHE_MAX) this.#cache.delete(this.#cache.keys().next().value);
    this.#cache.set(text, result);
    return result;
  }

  async #ask(q, signal, language) {
    const timeout = AbortSignal.timeout(LIMIT_MS);
    let status;
    let answer;
    try {
      const response = await longFetch(`${this.#baseUrl()}/get?${new URLSearchParams({ q, langpair: `${language}|en` })}`, {
        headers: named(USER_AGENT, { Accept: 'application/json' }),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      status = response.status;
      if (status === 429) throw usedUp(this.#wayOut, 'HTTP 429');
      answer = await response.json();
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (signal?.aborted) throw new AppError('cancelled', { cause: signal.reason });
      throw failed(error, this.#wayOut);
    }
    // The status in the body counts: a used-up day can come with HTTP 200 and a warning instead of a translation.
    const code = Number(answer?.responseStatus ?? status);
    const plain = String(answer?.responseData?.translatedText ?? '');
    if (code === 429 || answer?.quotaFinished === true || /^MYMEMORY WARNING/i.test(plain)) throw usedUp(this.#wayOut, `${code}: ${plain || answer?.responseDetails}`);
    if (code !== 200) throw failed(new Error(`MyMemory answered ${code}`), this.#wayOut);
    // Memories of other people come first in the answer and can be wrong; the machine translation is marked "MT!".
    const matches = Array.isArray(answer?.matches) ? answer.matches : [];
    return decode(String(matches.find((match) => match?.['created-by'] === 'MT!')?.translation || plain));
  }
}

/** Quotes and apostrophes come as in a web page. */
function decode(text) {
  const signs = { quot: '"', '#39': "'", '#039': "'", lt: '<', gt: '>', amp: '&' };
  return text.replace(/&(quot|#0?39|lt|gt|amp);/g, (_, name) => signs[name]);
}

const byteLength = (text) => new TextEncoder().encode(text).length;

/** Cuts a long text at sentences, commas or spaces so that every part fits. */
function split(text) {
  const room = PART_MAX_BYTES - byteLength(FRAME.ru);
  const parts = [];
  let rest = text.replace(/\s+/g, ' ').trim();
  while (byteLength(rest) > room) {
    let end = rest.length;
    while (byteLength(rest.slice(0, end)) > room) end = Math.floor(end * 0.95);
    const piece = rest.slice(0, end);
    const cut = Math.max(piece.lastIndexOf('. '), piece.lastIndexOf(', '));
    const at = cut > end / 3 ? cut + 1 : piece.lastIndexOf(' ') > 0 ? piece.lastIndexOf(' ') : end;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

const WAY_OUT = 'Можно написать описание по-английски или добавить бесплатный ключ Gemini в разделе «Ещё», «Ключи».';

const usedUp = (wayOut, said) =>
  new AppError('translation_failed', { cause: new Error(`MyMemory answered ${said}`.slice(0, 300)), message: `Бесплатный переводчик на сегодня исчерпан, а сервис фото понимает только английский. ${wayOut}` });

const failed = (cause, wayOut) =>
  new AppError('translation_failed', { cause, retryable: true, message: `Не получилось перевести описание, а сервис фото понимает только английский. Попробуйте ещё раз. ${wayOut}` });
