/**
 * Free photos from pollinations.ai, without a key. The service gives about one
 * picture every 45 seconds to one network address and says how long to wait.
 * We keep to that: the whole server has one line, sends one request at a time
 * and waits as long as it is told. Nothing here tries to get around the limit.
 */
import { FREE } from '../../../shared/options.js';
import { AppError, isNetworkError } from '../../errors.js';
import { sniffImage } from '../../../js/platform/sniff.js';
import { pause } from '../brain-tools.js';
import { longFetch, named, readBytes } from '../../../js/platform/http.js';
import { Line } from './line.js';

const USER_AGENT = 'self-hosted-photo-assistant/1.0 (Node.js server, one request at a time)';
const ANSWER_MAX_BYTES = 25 * 1024 * 1024;
/** The description travels inside the address, and long addresses are refused on the way. */
const PATH_MAX_CHARS = 6000;
/** Stands for a refusal that came as a picture: its words cannot be read, the usual reason is the limit. */
const PICTURE_OF_LIMIT = 'a picture instead of JSON, probably about the limit';
const SEED_MAX = 2 ** 31;

const DEFAULT_TIMES = {
  intervalMs: FREE.imageIntervalS * 1000,
  /** How long one person waits while the service gives nothing to anybody. */
  giveUpMs: 6 * 60_000,
  /** After giving up nobody asks for a while: automatic repeats must not start the long wait again. */
  restMs: 45_000,
  requestMs: 120_000,
  /** Pauses after an error of the service itself. */
  retryMs: [5000, 20_000],
  tickMs: 5000,
  probeMs: 12_000,
};

export class PhotoService {
  #baseUrl;
  #times;
  #line = new Line();
  #nextAt = 0; // the service will not give a picture earlier
  #movedAt = 0; // when the last picture arrived
  #gaveUpAt = 0;
  #lastRefusal; // for the server log
  #where;

  /** @param {{baseUrl:() => string, times?:Partial<typeof DEFAULT_TIMES>, where?:string}} options where = the place whose internet has to work */
  constructor({ baseUrl, times = {}, where = 'на компьютере, где работает программа' }) {
    this.#baseUrl = baseUrl;
    this.#where = where;
    this.#times = { ...DEFAULT_TIMES, ...times };
  }

  /**
   * @param {{prompt:string, width:number, height:number, signal?:AbortSignal, onStage?:(text:string) => void}} request
   * @returns {Promise<{buffer:Buffer, mime:string, width:number|null, height:number|null}>}
   */
  picture({ prompt, width, height, signal, onStage }) {
    const cameAt = Date.now();
    const onPlace = (ahead) => onStage?.(waitingText(this.#untilTurn(ahead)));
    return this.#line.run(() => this.#ask({ prompt, width, height, signal, onStage, cameAt }), { signal, onPlace });
  }

  /** Is the service reachable? Asks for the list of models, not for a picture. */
  async probe() {
    try {
      const response = await longFetch(`${this.#baseUrl()}/models`, {
        headers: named(USER_AGENT, { Accept: 'application/json' }),
        signal: AbortSignal.timeout(this.#times.probeMs),
      });
      await response.body?.cancel();
      return response.status < 500 ? { ok: true } : { ok: false, error: unavailable() };
    } catch (error) {
      return { ok: false, error: connectionError(error, this.#where) };
    }
  }

  async #ask({ prompt, width, height, signal, onStage, cameAt }) {
    const address = this.#address(prompt, width, height);
    const failures = [...this.#times.retryMs];
    if (Date.now() - this.#gaveUpAt < this.#times.restMs) throw tooLong(this.#lastRefusal);
    for (;;) {
      // Somebody else's picture means that the line moves, so patience starts again.
      const deadline = Math.max(cameAt, this.#movedAt) + this.#times.giveUpMs;
      await this.#waitForTurn({ deadline, signal, onStage });
      onStage?.('generating');
      const startedAt = Date.now();
      this.#nextAt = startedAt + this.#times.intervalMs;
      const answer = await this.#request(address, signal);
      if (answer.picture) {
        this.#movedAt = Date.now();
        return answer.picture;
      }
      if (answer.waitMs !== undefined) {
        this.#nextAt = Date.now() + answer.waitMs;
      } else {
        const retryMs = answer.error.retryable ? failures.shift() : undefined;
        if (retryMs === undefined) throw answer.error;
        this.#nextAt = Date.now() + retryMs;
      }
    }
  }

  async #waitForTurn({ deadline, signal, onStage }) {
    if (this.#nextAt > deadline) {
      this.#gaveUpAt = Date.now();
      throw tooLong(this.#lastRefusal);
    }
    for (;;) {
      const left = this.#nextAt - Date.now();
      if (left <= 0) return;
      onStage?.(waitingText(left));
      await pause(Math.min(left, this.#times.tickMs), signal);
    }
  }

  /** @returns {Promise<{picture?:object, waitMs?:number, error?:AppError}>} */
  async #request(address, signal) {
    const timeout = AbortSignal.timeout(this.#times.requestMs);
    try {
      const response = await longFetch(address, {
        // With "image/*" even a refusal comes as a picture with words on it instead of JSON.
        headers: named(USER_AGENT, { Accept: '*/*' }),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      const body = await readBytes(response, ANSWER_MAX_BYTES);
      if (response.ok) return pictureFrom(body);
      return this.#refusal(response, sniffImage(body) ? PICTURE_OF_LIMIT : new TextDecoder().decode(body));
    } catch (error) {
      if (signal?.aborted) throw new AppError('cancelled', { cause: signal.reason });
      return { error: connectionError(error, this.#where) };
    }
  }

  #refusal({ status, headers }, text) {
    const told = headers.get('retry-after');
    const cause = new Error(`pollinations.ai answered ${status}, Retry-After ${told ?? 'none'}: ${text.slice(0, 300)}`);
    if (status === 429 || (status === 402 && (told || /FREE_LIMIT|retry after|\blimit/i.test(text)))) {
      this.#lastRefusal = cause;
      return { waitMs: waitTold(told, text) ?? this.#times.intervalMs };
    }
    if (status >= 500 || status === 408) return { error: unavailable(cause) };
    if (status === 401 || status === 402 || status === 403) {
      return { error: new AppError('ai_failed', { cause, message: 'Бесплатный сервис фото больше не отвечает без ключа. Возможно, он изменил правила.' }) };
    }
    if (status === 400 || status === 422 || status === 451) {
      return { error: new AppError('ai_blocked', { cause, message: 'Бесплатный сервис не принял это описание. Измените его и попробуйте ещё раз.' }) };
    }
    return { error: new AppError('ai_failed', { cause, message: `Бесплатный сервис фото ответил ошибкой ${status}. Попробуйте позже.` }) };
  }

  #address(prompt, width, height) {
    const query = new URLSearchParams({
      width: String(width),
      height: String(height),
      seed: String(Math.floor(Math.random() * SEED_MAX)),
      private: 'true',
      nologo: 'true',
    });
    return `${this.#baseUrl()}/prompt/${pathOf(prompt)}?${query}`;
  }

  #untilTurn(ahead) {
    return Math.max(0, this.#nextAt - Date.now()) + (ahead - 1) * this.#times.intervalMs;
  }
}

function pictureFrom(buffer) {
  const info = sniffImage(buffer);
  if (!info) {
    return { error: new AppError('ai_empty', { retryable: true, message: 'Бесплатный сервис прислал не картинку. Попробуйте ещё раз через пару минут.' }) };
  }
  return { picture: { buffer, mime: info.mime, width: info.width, height: info.height } };
}

/** The header is exact; the sentence "Retry after 20s" is a fallback. One second more covers rounding. */
function waitTold(header, text) {
  const seconds = Number.parseFloat(header ?? '');
  if (Number.isFinite(seconds)) return (Math.max(0, seconds) + 1) * 1000;
  const date = Date.parse(header ?? '');
  if (Number.isFinite(date)) return Math.max(0, date - Date.now()) + 1000;
  const said = /retry after\s+(\d+(?:\.\d+)?)\s*(ms|m|s)?/i.exec(text);
  if (!said) return undefined;
  const unit = { ms: 1, m: 60_000 }[said[2]?.toLowerCase()] ?? 1000;
  return Number(said[1]) * unit + 1000;
}

function pathOf(prompt) {
  // A path of dots only would mean another folder.
  let text = prompt.replace(/\s+/g, ' ').trim().toWellFormed().replace(/^\.+/, '') || 'photo';
  while (encodeURIComponent(text).length > PATH_MAX_CHARS) {
    const shorter = text.slice(0, Math.floor(text.length * 0.9)).toWellFormed();
    text = shorter.slice(0, Math.max(shorter.lastIndexOf(' '), Math.floor(shorter.length / 2)));
  }
  return encodeURIComponent(text);
}

function waitingText(ms) {
  const seconds = Math.ceil(ms / 1000);
  const left = seconds < 90 ? `${Math.max(1, seconds)} с` : `${Math.round(seconds / 60)} мин`;
  return `Ждём очередь бесплатного сервиса, ещё ${left}`;
}

const tooLong = (cause) =>
  new AppError('ai_unavailable', { retryable: true, cause, message: 'Бесплатный сервис фото сейчас перегружен: ждать пришлось бы больше 6 минут. Попробуйте позже.' });

const unavailable = (cause) =>
  new AppError('ai_unavailable', { retryable: true, cause, message: 'Бесплатный сервис фото сейчас не работает. Попробуйте через несколько минут.' });

function connectionError(error, where) {
  if (error?.name === 'TimeoutError') {
    return new AppError('ai_timeout', { retryable: true, cause: error, message: 'Бесплатный сервис фото не ответил вовремя. Попробуйте ещё раз.' });
  }
  if (isNetworkError(error)) {
    return new AppError('ai_network', {
      retryable: true,
      cause: error,
      message: `Нет связи с бесплатным сервисом фото. Проверьте интернет ${where}.`,
    });
  }
  return new AppError('ai_failed', { cause: error });
}
