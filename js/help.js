/** Where in the app a problem can be solved. Only the owner sees keys and limits. */
import { getState } from './store.js';

const PLACES = {
  ai_not_configured: ['Открыть ключи', '/settings/keys'],
  ai_key_invalid: ['Открыть ключи', '/settings/keys'],
  brain_key_invalid: ['Открыть ключи', '/settings/keys'],
  ai_model_missing: ['Выбрать модель', '/settings/assistant'],
  daily_limit: ['Изменить лимит', '/settings/limits'],
};

/** @returns {{label:string, href:string} | null} */
export function helpFor(error) {
  const place = PLACES[error?.code];
  if (!place || getState().user?.role !== 'owner') return null;
  return { label: place[0], href: `#${place[1]}` };
}
