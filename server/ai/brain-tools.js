/** Small things shared by the assistants. */
import { AppError } from '../errors.js';

/**
 * The saved conversation cannot be continued: it has expired at the provider,
 * was made by another model, or grew too big. Thrown before anything was
 * answered; ChatService then starts again from a transcript of the chat.
 */
export class ConversationLost extends Error {
  constructor(reason, options) {
    super(reason, options);
    this.name = 'ConversationLost';
  }
}

/** Works in Node and in a browser. */
export function pause(ms, signal) {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(new AppError('cancelled', { cause: signal.reason }));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, ms);
    if (signal?.aborted) stop();
    else signal?.addEventListener('abort', stop, { once: true });
  });
}

export function stopIfAborted(signal) {
  if (signal?.aborted) throw new AppError('cancelled', { cause: signal.reason });
}

/** Parse tool arguments that came as text. Broken text is an answer to the model, not an exception. */
export function parseArguments(raw) {
  if (typeof raw !== 'string') return { args: raw ?? {} };
  if (raw.trim() === '') return { args: {} };
  try {
    return { args: JSON.parse(raw) };
  } catch {
    return { invalid: raw };
  }
}

/** Runs one tool call, or explains to the model why its arguments could not be read. */
export async function runTool(callTool, { id, name, args, invalid }) {
  if (invalid === undefined) return callTool({ id, name, args });
  return {
    isError: true,
    content: [{ type: 'text', text: `The arguments are not valid JSON, nothing was done. Send the call again. ${JSON.stringify({ INVALID_JSON: invalid.slice(0, 2000) })}` }],
  };
}
