/** localStorage that never throws: private windows and embedded pages may forbid it. */
const PREFIX = 'kadr.';

export function readText(key, fallback = null) {
  try {
    return localStorage.getItem(PREFIX + key) ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeText(key, value) {
  try {
    if (value === null || value === undefined || value === '') localStorage.removeItem(PREFIX + key);
    else localStorage.setItem(PREFIX + key, value);
  } catch {
    // Nothing to do: the value simply does not survive a reload.
  }
}

export function readJson(key, fallback = null) {
  const text = readText(key);
  if (!text) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

export function writeJson(key, value) {
  writeText(key, value === null || value === undefined ? null : JSON.stringify(value));
}

/** Forget everything that belongs to a signed-in person; the theme stays. */
export function clearPersonal() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX) && key !== `${PREFIX}theme`) localStorage.removeItem(key);
    }
  } catch {
    // See above.
  }
}
