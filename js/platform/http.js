/** Stands for server/ai/http.js in the browser: the same exports over the page's own fetch. */

// Safari before 17.4 does not have it.
AbortSignal.any ??= (signals) => {
  const controller = new AbortController();
  for (const signal of signals) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
  }
  return controller.signal;
};

export async function longFetch(url, init) {
  try {
    return await fetch(url, { ...init, credentials: 'omit' });
  } catch (error) {
    // Every browser words a lost connection in its own way: "Failed to fetch", "Load failed".
    if (error instanceof TypeError) throw new Error('fetch failed', { cause: error });
    throw error;
  }
}

/** A page cannot name itself: the browser sends its own name. */
export const named = (_agent, headers = {}) => headers;

/** @returns {Promise<Uint8Array>} */
export async function readBytes(response, max) {
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > max) throw new Error('The answer is too big');
  return new Uint8Array(buffer);
}
