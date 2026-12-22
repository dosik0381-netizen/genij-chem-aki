import { useEffect, useMemo, useState } from '../vendor/preact-hooks.js';

/**
 * Hash routes: `#/chat/cht_1`, `#/setup?code=KOD-…`. The current path is kept
 * in memory and the address bar mirrors it, so the interface also works where
 * the address cannot be changed (an embedded preview).
 */
let path = readAddress();
const listeners = new Set();

window.addEventListener('hashchange', () => {
  const next = readAddress();
  if (next !== path) change(next);
});

export function currentRoute() {
  return parse(path);
}

/** @param {string} next for example '/chat' or '/studio/video' */
export function go(next, { replace = false } = {}) {
  if (next === path) return;
  change(next);
  try {
    if (replace) history.replaceState(history.state, '', `#${next}`);
    else location.hash = next;
  } catch {
    // The page is embedded somewhere without its own address.
  }
}

export function useRoute() {
  const [value, setValue] = useState(path);
  useEffect(() => {
    const update = () => setValue(path);
    update();
    listeners.add(update);
    return () => listeners.delete(update);
  }, []);
  return useMemo(() => parse(value), [value]);
}

function change(next) {
  path = next;
  for (const listener of [...listeners]) listener();
}

function readAddress() {
  const hash = location.hash.replace(/^#/, '');
  return hash.startsWith('/') ? hash : `/${hash}`;
}

function parse(value) {
  const [pathname, query = ''] = value.split('?');
  const [screen = 'chat', id = null] = pathname.split('/').filter(Boolean).map(decode);
  return { screen, id, query: new URLSearchParams(query), path: value };
}

function decode(part) {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}
