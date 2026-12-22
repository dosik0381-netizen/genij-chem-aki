import { useEffect, useState } from '../vendor/preact-hooks.js';
import { readText, writeText } from './storage.js';

const COLORS = { light: '#F4F6F4', dark: '#0E1210' };
const systemDark = matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set();

export const THEMES = [
  { id: 'system', label: 'Как в системе', icon: 'monitor' },
  { id: 'light', label: 'Светлая', icon: 'sun' },
  { id: 'dark', label: 'Тёмная', icon: 'moon' },
];

export const themeChoice = () => readText('theme', 'system');

/** What is on the screen now: 'light' or 'dark'. */
export function resolvedTheme() {
  const choice = themeChoice();
  if (choice === 'light' || choice === 'dark') return choice;
  return systemDark.matches ? 'dark' : 'light';
}

export function setTheme(choice) {
  writeText('theme', choice === 'system' ? null : choice);
  apply();
}

/** Keep the page, the browser frame and the system setting in step. */
export function startTheme() {
  systemDark.addEventListener('change', apply);
  window.addEventListener('storage', apply);
  apply();
}

export function useTheme() {
  const [theme, set] = useState(resolvedTheme);
  useEffect(() => {
    const update = () => set(resolvedTheme());
    listeners.add(update);
    return () => listeners.delete(update);
  }, []);
  return theme;
}

function apply() {
  const theme = resolvedTheme();
  document.documentElement.dataset.theme = theme;
  // With a manual choice both meta tags must show the same colour.
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    const system = meta.media.includes('dark') ? 'dark' : 'light';
    meta.content = COLORS[themeChoice() === 'system' ? system : theme];
  }
  for (const listener of listeners) listener();
}
