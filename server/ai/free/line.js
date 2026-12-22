/**
 * A line of tasks that run strictly one after another, in the order they came.
 * A task that is cancelled while it waits leaves the line at once.
 */
import { AppError } from '../../errors.js';

export class Line {
  #waiting = [];
  #busy = false;

  /**
   * @template T
   * @param {() => Promise<T>} task
   * @param {{signal?:AbortSignal, onPlace?:(ahead:number) => void}} [options]
   *   `onPlace` hears how many tasks are in front, now and after every move of the line.
   * @returns {Promise<T>}
   */
  run(task, { signal, onPlace } = {}) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(new AppError('cancelled', { cause: signal.reason }));
      const entry = {
        onPlace,
        start: async () => {
          signal?.removeEventListener('abort', leave);
          try {
            resolve(await task());
          } catch (error) {
            reject(error);
          }
        },
      };
      const leave = () => {
        this.#waiting = this.#waiting.filter((other) => other !== entry);
        reject(new AppError('cancelled', { cause: signal.reason }));
        this.#tellPlaces();
      };
      signal?.addEventListener('abort', leave, { once: true });
      this.#waiting.push(entry);
      if (this.#busy) this.#tellPlaces();
      else this.#next();
    });
  }

  async #next() {
    const entry = this.#waiting.shift();
    this.#busy = Boolean(entry);
    if (!entry) return;
    this.#tellPlaces();
    await entry.start();
    this.#next();
  }

  #tellPlaces() {
    this.#waiting.forEach(({ onPlace }, index) => onPlace?.(index + 1));
  }
}
