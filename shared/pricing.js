// Prices of the paid tier in US dollars, copied from
// https://aistudio.google.com/docs/pricing and Anthropic's price list.
// They are estimates for the interface and for the daily limit: the real bill
// is the one Google or Anthropic shows.

export const PRICES_CHECKED_ON = '2026-12-22';
export const PRICING_URL = 'https://aistudio.google.com/docs/pricing';

/** Price of one generated picture, by output size. */
export const IMAGE_PRICE_USD = { '1K': 0.0336, '2K': 0.0504, '4K': 0.113, '8K': 0.3402 };
/** One input picture is about 1,120 tokens at $1.50 per million. */
export const IMAGE_INPUT_USD = 0.0017;
/** Price of one second of generated video, by resolution. */
export const VIDEO_SECOND_USD = { '360p': 0.023, '720p': 0.07, '1080p': 0.104, '4k': 0.209 };

/** Text models, dollars per one million tokens. */
export const TEXT_PRICES = {
  'gemini-helium': { input: 1.5, output: 7.5, cacheRead: 0.075, cacheWrite: 1.5 },
  'claude-opus-5-6': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
};
/** Used when the owner picked a model that is not in the table: better too high than free. */
const FALLBACK_TEXT_PRICE = { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 };

const VIDEO_TYPES = new Set(['video', 'video_edit', 'video_extend']);

/**
 * Estimated price of a job before it runs.
 * @param {{type:string, params?:object, inputCount?:number, engine?:'free'|'gemini'}} job
 *   For video_edit pass params.durationS = the length of the source clip.
 * @returns {number} US dollars
 */
export function estimateJobUsd({ type, params = {}, inputCount = 0, engine = 'gemini' }) {
  if (engine === 'free') return 0;
  const inputs = Math.max(0, inputCount) * IMAGE_INPUT_USD;
  if (VIDEO_TYPES.has(type)) {
    const perSecond = VIDEO_SECOND_USD[params.resolution] ?? VIDEO_SECOND_USD['720p'];
    const seconds = Number(params.durationS) > 0 ? Number(params.durationS) : 10;
    return round(perSecond * seconds + inputs);
  }
  const perImage = IMAGE_PRICE_USD[params.size] ?? IMAGE_PRICE_USD['1K'];
  const count = type === 'image' || type === 'image_edit' ? clampCount(params.count) : 1;
  return round((perImage + inputs) * count);
}

/**
 * Price of a text request from its token usage.
 * @param {string} model
 * @param {{input?:number, output?:number, cacheRead?:number, cacheWrite?:number}} tokens
 *   `input` excludes cached tokens.
 */
export function textUsd(model, { input = 0, output = 0, cacheRead = 0, cacheWrite = 0 } = {}) {
  const price = TEXT_PRICES[model] ?? FALLBACK_TEXT_PRICE;
  return (
    (input * price.input + output * price.output + cacheRead * price.cacheRead + cacheWrite * price.cacheWrite) /
    1_000_000
  );
}

/** "$0.03", "$1.56", "меньше $0.01" */
export function formatUsd(usd) {
  if (!Number.isFinite(usd) || usd <= 0) return '$0';
  if (usd < 0.01) return 'меньше $0.01';
  return `$${usd.toFixed(2)}`;
}

function clampCount(count) {
  const n = Math.round(Number(count));
  return Number.isFinite(n) ? Math.min(4, Math.max(1, n)) : 1;
}

function round(value) {
  return Math.round(value * 10000) / 10000;
}
