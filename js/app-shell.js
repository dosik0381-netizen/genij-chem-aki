/**
 * Runs first and only matters inside the Android app (folder android/), which
 * gives the page the object `AkiApp`. A web view cannot save blob: files, open
 * the share sheet or keep the screen on, so these calls go to the app.
 */
(() => {
  const app = globalThis.AkiApp;
  if (!app) return;
  document.documentElement.dataset.app = 'android';

  const blobs = new Map();
  const { createObjectURL, revokeObjectURL } = URL;
  URL.createObjectURL = (source) => {
    const url = createObjectURL.call(URL, source);
    if (source instanceof Blob) blobs.set(url, source);
    return url;
  };
  URL.revokeObjectURL = (url) => {
    blobs.delete(url);
    revokeObjectURL.call(URL, url);
  };

  // Files go over in parts, a clip as one string would not fit in memory. The size divides by 3, so base64 parts have no padding inside.
  const PART = 3 * 256 * 1024;
  const base64 = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  async function send(blob, name, share) {
    const id = app.begin(name, blob.type);
    if (!id) throw new Error('The app could not create the file');
    for (let at = 0; at < blob.size; at += PART) {
      if (!app.part(id, await base64(blob.slice(at, at + PART)))) throw new Error('The app could not write the file');
    }
    app.finish(id, share);
  }

  /** @returns {boolean} true when the app takes the file */
  const save = (link) => {
    const blob = link.hasAttribute('download') && blobs.get(link.href);
    if (!blob) return false;
    send(blob, link.download || 'file', false).catch((error) => app.failed(String(error)));
    return true;
  };
  addEventListener(
    'click',
    (event) => {
      const link = event.target instanceof Element && event.target.closest('a[download]');
      if (link && save(link)) event.preventDefault();
    },
    true,
  );
  // Links that are not on the page do not send their clicks up to the window.
  const { click } = HTMLAnchorElement.prototype;
  HTMLAnchorElement.prototype.click = function press() {
    if (this.isConnected || !save(this)) click.call(this);
  };

  const put = (target, name, value) => Object.defineProperty(target, name, { value, configurable: true, writable: true });
  put(navigator, 'canShare', (data) => Boolean(data?.files?.length));
  put(navigator, 'share', async ({ files }) => {
    for (const file of files) await send(file, file.name, true);
  });
  put(navigator, 'wakeLock', {
    request: async () => {
      app.keepAwake(true);
      const lock = {
        released: false,
        release: async () => {
          lock.released = true;
          app.keepAwake(false);
        },
      };
      return lock;
    },
  });
  // Exists in a web view but never hears anything. The keyboard has its own microphone.
  put(globalThis, 'SpeechRecognition', undefined);
  put(globalThis, 'webkitSpeechRecognition', undefined);
})();
