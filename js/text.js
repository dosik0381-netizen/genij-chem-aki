/** Russian wording of numbers, dates, sizes and money. NBSP keeps a number with its unit. */
import { formatUsd } from '../shared/pricing.js';

const NBSP = '\u00A0';
const rules = new Intl.PluralRules('ru');
const numbers = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });

export function plural(n, one, few, many) {
  return { one, few, many }[rules.select(Math.abs(n))] ?? few;
}

/** count(3, 'фото', 'фото', 'фото') -> "3 фото" */
export const count = (n, one, few, many) => `${numbers.format(n)}${NBSP}${plural(n, one, few, many)}`;

export const seconds = (n) => count(n, 'секунда', 'секунды', 'секунд');
/** Goes after «около»: about 4 seconds is «около 4 секунд», not «секунды». */
export const aboutSeconds = (n) => `около${NBSP}${count(n, 'секунды', 'секунд', 'секунд')}`;
export const photos = (n) => count(n, 'фото', 'фото', 'фото');
export const files = (n) => count(n, 'файл', 'файла', 'файлов');

/** 24000 -> "0:24" */
export function clock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function fileSize(bytes) {
  if (bytes < 1024 * 1024) return `${numbers.format(Math.max(1, Math.round(bytes / 1024)))}${NBSP}КБ`;
  return `${numbers.format(bytes / (1024 * 1024))}${NBSP}МБ`;
}

export const dimensions = (width, height) => (width && height ? `${width} × ${height}` : '');

const timeFormat = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });
const yearFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

/** "только что", "5 минут назад", "сегодня, 14:20", "вчера, 9:05", "3 мая", "3 мая 2025 г." */
export function when(time, now = Date.now()) {
  const minutes = Math.round((now - time) / 60_000);
  if (minutes < 1) return 'только что';
  if (minutes < 60) return `${count(minutes, 'минуту', 'минуты', 'минут')} назад`;
  const days = daysBetween(time, now);
  if (days === 0) return `сегодня, ${timeFormat.format(time)}`;
  if (days === 1) return `вчера, ${timeFormat.format(time)}`;
  return new Date(time).getFullYear() === new Date(now).getFullYear() ? dayFormat.format(time) : yearFormat.format(time);
}

export const fullDate = (time) => `${yearFormat.format(time)}, ${timeFormat.format(time)}`;

/** Heading for a group of chats: "Сегодня", "Вчера", "На этой неделе", "Раньше". */
export function dayGroup(time, now = Date.now()) {
  const days = daysBetween(time, now);
  if (days <= 0) return 'Сегодня';
  if (days === 1) return 'Вчера';
  return days < 7 ? 'На этой неделе' : 'Раньше';
}

/** '2026-12-22' -> "22 декабря" */
export const dayName = (day) => dayFormat.format(new Date(`${day}T12:00:00`));

function daysBetween(from, to) {
  const midnight = (value) => new Date(value).setHours(0, 0, 0, 0);
  return Math.round((midnight(to) - midnight(from)) / 86_400_000);
}

export const usd = formatUsd;
/** "около $0.07", "меньше $0.01" */
export const aboutUsd = (value) => (value > 0 && value < 0.01 ? formatUsd(value) : `около${NBSP}${formatUsd(value)}`);

export const firstName = (user) => (user?.name ?? '').trim().split(/\s+/)[0] ?? '';

export function capitalize(text) {
  return text ? text[0].toLocaleUpperCase('ru') + text.slice(1) : '';
}
