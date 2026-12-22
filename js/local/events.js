/** The live stream of the server version, inside the page. */
const listeners = new Set();

/** Events arrive after the current step, in order, as they would from a server. */
export function publish(name, data) {
  for (const listener of listeners) queueMicrotask(() => listeners.has(listener) && listener(name, data));
}

/** @param {{onEvent:(name:string, data:object) => void, onState:(state:string) => void}} listener */
export function connectEvents({ onEvent, onState }) {
  const listener = (name, data) => onEvent(name, data);
  const hello = () =>
    queueMicrotask(() => {
      if (!listeners.has(listener)) return;
      onState('open');
      listener('hello', { at: Date.now() });
    });
  listeners.add(listener);
  hello();
  return { retry: hello, close: () => listeners.delete(listener) };
}
