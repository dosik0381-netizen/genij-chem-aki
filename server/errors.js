/**
 * Every error a person can see goes through this file: a stable code, a clear
 * Russian sentence, and, when there is something to do about it, one action.
 */
const KEY_URL = 'https://aistudio.google.com/apikey';
const BILLING_URL = 'https://aistudio.google.com/billing';
export const GET_KEY = { label: 'Получить ключ Gemini', url: KEY_URL };

const CATALOG = {
  // Requests and access
  bad_request: [400, 'Не получилось разобрать запрос. Обновите страницу и попробуйте ещё раз.'],
  validation: [400, 'Проверьте поля: что-то заполнено неверно.'],
  unauthorized: [401, 'Войдите через Google, чтобы продолжить.'],
  forbidden: [403, 'Сюда нет доступа.'],
  pending_approval: [403, 'Владелец ещё не открыл вам доступ. Попросите его подтвердить ваш вход.'],
  blocked: [403, 'Владелец закрыл доступ для этого аккаунта.'],
  bad_origin: [403, 'Запрос пришёл с другого адреса. Откройте приложение по его основному адресу.'],
  not_found: [404, 'Не нашли то, что вы искали. Возможно, это уже удалено.'],
  conflict: [409, 'Сейчас это сделать нельзя.'],
  too_large: [413, 'Файл слишком большой.'],
  unsupported_media: [415, 'Такой файл не подходит. Нужны фото JPG, PNG, WebP или видео MP4, MOV, WebM.'],
  rate_limited: [429, 'Слишком много запросов подряд. Подождите минуту.'],
  internal: [500, 'Что-то сломалось на сервере. Попробуйте ещё раз.'],

  // Sign-in
  auth_not_configured: [503, 'Вход через Google ещё не настроен.'],
  auth_invalid: [401, 'Google не подтвердил вход. Попробуйте войти ещё раз.'],
  auth_expired: [401, 'Страница входа устарела. Обновите её и войдите ещё раз.'],
  auth_email_unverified: [403, 'Почта этого Google-аккаунта не подтверждена.'],
  setup_code_invalid: [403, 'Код настройки не подошёл. Он напечатан в окне, где запущен сервер.'],

  // Money
  daily_limit: [402, 'Дневной лимит расходов исчерпан. Он обновится завтра, или владелец может его поднять.'],

  // Free mode
  needs_paid: [409, 'В бесплатном режиме это не работает. Для этого нужен платный ключ Google, его включают в настройках.'],

  // Media rules checked by the app
  needs_paid: [409, 'Это умеет только платный ключ Google. Бесплатно можно создать фото по описанию и сделать движение из фото.'],
  asset_missing: [404, 'Этот файл уже удалён.'],
  video_not_editable: [
    409,
    'Это видео нельзя изменить: Google хранит исходник ограниченное время, и оно уже прошло. Создайте видео заново.',
  ],
  video_too_long: [409, 'Видео слишком длинное для этого действия.'],
  image_too_small: [409, 'Для 8K исходник слишком маленький. Сначала увеличьте фото до 2K.'],

  // The free photo service understands only English
  translation_failed: [503, 'Не получилось перевести описание на английский. Попробуйте ещё раз или напишите его по-английски.'],

  // Problems on the side of the AI services
  ai_not_configured: [503, 'Ключ Gemini ещё не добавлен, поэтому генерация не работает.'],
  ai_key_invalid: [502, 'Google не принял ключ Gemini. Проверьте его в настройках.', { label: 'Открыть ключи Google', url: KEY_URL }],
  ai_billing: [
    502,
    'На аккаунте Google не включена оплата или закончились деньги. Фото и видео работают только с оплатой.',
    { label: 'Открыть оплату Google', url: BILLING_URL },
  ],
  ai_quota: [502, 'Google временно ограничил число запросов. Подождите несколько минут и повторите.'],
  ai_region: [502, 'Google не даёт пользоваться этим сервисом из страны, где работает сервер.'],
  ai_model_missing: [502, 'Google больше не предлагает эту модель. Выберите другую в настройках.'],
  ai_unavailable: [502, 'Сервис Google сейчас перегружен. Попробуйте через пару минут.'],
  ai_timeout: [504, 'Google не ответил вовремя. Попробуйте ещё раз или уменьшите качество.'],
  ai_network: [502, 'Нет связи с Google. Проверьте интернет на компьютере, где работает сервер.'],
  ai_blocked: [422, 'Google отказался делать это по своим правилам. Измените описание и попробуйте ещё раз.'],
  ai_blocked_people: [422, 'Google не разрешил такое изображение человека. Измените описание или возьмите другое фото.'],
  ai_empty: [502, 'Google ничего не вернул. Опишите задачу чуть подробнее и повторите.'],
  ai_bad_input: [422, 'Google не принял эти настройки. Поменяйте формат, качество или исходные файлы.'],
  ai_failed: [502, 'Не получилось сгенерировать. Попробуйте ещё раз.'],
  brain_failed: [502, 'Ассистент не смог ответить. Попробуйте ещё раз.'],
  brain_key_invalid: [502, 'Ключ Claude не принят. Проверьте его в настройках или переключите ассистента на Gemini.'],
  brain_refused: [422, 'Ассистент не может помочь с этим запросом.'],
  interrupted: [500, 'Сервер перезапустился во время работы. Нажмите «Повторить».'],
  cancelled: [499, 'Остановлено.'],
};

export class AppError extends Error {
  /**
   * @param {keyof typeof CATALOG} code
   * @param {{message?:string, status?:number, action?:object, details?:unknown, cause?:unknown, retryable?:boolean}} [options]
   *   `message` replaces the catalog sentence and must also be readable Russian.
   */
  constructor(code, { message, status, action, details, cause, retryable = false } = {}) {
    const entry = CATALOG[code] ?? CATALOG.internal;
    super(message ?? entry[1], cause ? { cause } : undefined);
    this.name = 'AppError';
    this.code = CATALOG[code] ? code : 'internal';
    this.status = status ?? entry[0];
    this.action = action ?? entry[2] ?? null;
    this.details = details;
    /** True when trying the same request again soon can help. */
    this.retryable = retryable;
  }

  toJSON() {
    return { code: this.code, message: this.message, ...(this.action ? { action: this.action } : {}) };
  }
}

const BLOCKED = new Set([
  'safety',
  'recitation',
  'language',
  'prohibited_content',
  'spii',
  'blocklist',
  'content_blocked',
  'image_other',
  'image_recitation',
]);
const BLOCKED_PEOPLE = new Set(['image_safety', 'image_prohibited_content']);

/**
 * Turn an error from the Gemini API (SDK exception, `interaction.errors[]` item
 * or network failure) into an AppError. The original stays in `cause` for the
 * server log and is never sent to the browser.
 * @param {unknown} error
 */
export function fromGeminiError(error) {
  if (error instanceof AppError) return error;
  const status = Number(error?.status ?? error?.statusCode ?? 0);
  const body = geminiErrorBody(error);
  const reasons = Array.isArray(body.details) ? body.details.map((detail) => detail?.reason).filter(Boolean) : [];
  const code = String(typeof body.code === 'string' ? body.code : (body.status ?? error?.code ?? '')).toLowerCase();
  const text = `${body.message ?? ''} ${reasons.join(' ')} ${error?.message ?? ''}`;
  const wrap = (appCode, options) => new AppError(appCode, { cause: error, ...options });

  if (isAbortError(error)) return wrap('cancelled');
  if (neverSent(error)) return wrap('ai_network', { retryable: true });
  if (/location is not supported|unsupported.*(country|region|location)/i.test(text)) return wrap('ai_region');
  if (BLOCKED_PEOPLE.has(code)) return wrap('ai_blocked_people');
  if (BLOCKED.has(code)) return wrap('ai_blocked');
  if (code === 'no_image' || code === 'no_video') return wrap('ai_empty', { retryable: true });
  if (/api key (not valid|expired|invalid)|invalid (api|auth) key|API_KEY_|reported as leaked/i.test(text)) return wrap('ai_key_invalid');
  if (status === 429 || /rate_limit|quota|too_many_requests|resource_exhausted/.test(code)) {
    // Every 429 mentions "plan and billing". Only a limit of zero means that
    // the project is free and can never make pictures.
    return /limit:\s*0\b|free[_ ]tier|spend(ing)? (cap|limit)/i.test(text) ? wrap('ai_billing') : wrap('ai_quota', { retryable: true });
  }
  if (code === 'payment_required' || status === 402 || /billing|prepay|payment|credit balance|free[_ ]tier|verification/i.test(text)) {
    return wrap('ai_billing');
  }
  if (status === 401 || status === 403 || ['authentication', 'unauthenticated', 'permission_denied'].includes(code)) return wrap('ai_key_invalid');
  if (code === 'model_not_found' || (status === 404 && /model/i.test(text))) return wrap('ai_model_missing');
  if (status === 404 || code === 'not_found') return wrap('not_found');
  if (status === 501 || code === 'unimplemented') return wrap('ai_bad_input');
  if (status === 504 || ['deadline_exceeded', 'gateway_timeout'].includes(code) || isTimeout(error, text)) return wrap('ai_timeout');
  if (status >= 500 || ['api_error', 'internal', 'service_unavailable', 'unavailable'].includes(code)) {
    return wrap('ai_unavailable', { retryable: true });
  }
  if (
    status === 400 ||
    status === 416 ||
    ['invalid_request', 'failed_precondition', 'invalid_argument', 'out_of_range', 'parameter_unknown'].includes(code)
  ) {
    return wrap('ai_bad_input');
  }
  // The request may have reached Google and may have been billed, so it is not
  // repeated without asking the person.
  if (isNetworkError(error)) return wrap('ai_network', { message: 'Связь с Google прервалась во время работы. Попробуйте ещё раз.' });
  return wrap('ai_failed');
}

/**
 * The `{code, message, status, details}` object inside a Gemini error. The API
 * wraps it differently depending on the endpoint: `{error:{…}}`, `[{error:{…}}]`
 * (Interactions API over plain HTTP), or a JSON string in `body` / `message` of
 * the SDK exception. Checked against the live API in December 2026.
 */
function geminiErrorBody(error) {
  for (const source of [error?.body, error?.error, error?.message, error]) {
    let value = source;
    if (typeof value === 'string') {
      try {
        value = JSON.parse(value);
      } catch {
        continue;
      }
    }
    if (Array.isArray(value)) value = value[0];
    const inner = value?.error ?? value;
    if (inner && typeof inner === 'object' && (inner.message || inner.code) && !(inner instanceof Error)) return inner;
  }
  return error && typeof error === 'object' ? error : {};
}

/** The request was stopped by our own AbortSignal; both SDKs have their own class for it. */
export function isAbortError(error) {
  return error?.name === 'AbortError' || error?.name === 'APIUserAbortError' || error?.constructor?.name === 'APIUserAbortError';
}

export function isNetworkError(error) {
  for (let e = error, i = 0; e && i < 5; e = e.cause, i += 1) {
    if (/ECONN|ENOTFOUND|EAI_AGAIN|EPIPE|ENETUNREACH|EHOSTUNREACH|UND_ERR/.test(String(e.code ?? ''))) return true;
    if (/fetch failed|network|connection (error|closed|reset)|socket/i.test(String(e.message ?? ''))) return true;
  }
  return false;
}

/** The connection was refused or never opened, so the other side did not see the request. */
function neverSent(error) {
  return hasCause(error, /^(ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|UND_ERR_CONNECT_TIMEOUT)$/);
}

function isTimeout(error, text) {
  return /timed? ?out|timeout/i.test(`${error?.name} ${text}`) || hasCause(error, /^(ETIMEDOUT|UND_ERR_(HEADERS|BODY)_TIMEOUT)$/);
}

function hasCause(error, codes) {
  for (let e = error, i = 0; e && i < 5; e = e.cause, i += 1) if (codes.test(String(e.code ?? ''))) return true;
  return false;
}

/** Any thrown value -> AppError, for the API error handler and for stored job errors. */
export function toAppError(error) {
  if (error instanceof AppError) return error;
  if (isAbortError(error)) return new AppError('cancelled', { cause: error });
  if (error?.type === 'entity.too.large') return new AppError('too_large', { cause: error });
  if (error?.type === 'entity.parse.failed') return new AppError('bad_request', { cause: error });
  return new AppError('internal', { cause: error });
}
