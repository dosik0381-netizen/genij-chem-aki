import { useEffect, useRef, useState } from '../../vendor/preact-hooks.js';
import { cx, html } from '../html.js';
import { clock } from '../text.js';
import { Icon } from './icons.js';

/** Width divided by height; files without a known size count as square. */
export const ratioOf = ({ width, height }) => (width && height ? width / height : 1);

export const altOf = (asset) => asset.title || asset.prompt || (asset.kind === 'video' ? 'Видео без названия' : 'Фото без названия');

/** Transparent pictures lie on a checkerboard. */
const mayBeClear = (asset) => asset.mime === 'image/png' || asset.mime === 'image/webp';

/** Small picture that fills its box. Videos show a poster and their length. */
export function Thumb({ asset, eager = false }) {
  const src = asset.thumbUrl ?? (asset.kind === 'image' ? asset.url : null);
  const [broken, setBroken] = useState(null);
  const [ready, setReady] = useState(null);
  return html`<span class="thumb">
    ${src && broken !== src
      ? html`<img
          class=${cx('thumb__img', ready === src && mayBeClear(asset) && 'is-clear')}
          src=${src}
          alt=${altOf(asset)}
          loading=${eager ? 'eager' : 'lazy'}
          decoding="async"
          draggable=${false}
          onLoad=${() => setReady(src)}
          onError=${() => setBroken(src)}
        />`
      : html`<span class="thumb__blank"><${Icon} name=${asset.kind} size=${28} /><span class="visually-hidden">${altOf(asset)}</span></span>`}
    ${asset.kind === 'video' ? html`<span class="thumb__length numbers"><${Icon} name="play" size=${14} />${asset.duration ? clock(asset.duration * 1000) : 'видео'}</span>` : null}
  </span>`;
}

/** The place of a file that was deleted. */
export function Gone({ kind = 'image', children }) {
  return html`<span class="gone"><${Icon} name=${kind} size=${24} /><span>${children ?? 'Файл удалён'}</span></span>`;
}

/** A large picture: the preview appears at once, the full file replaces it when it has loaded. */
export function Picture({ asset, contain = false }) {
  const [ready, setReady] = useState(false);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setReady(false);
    setBroken(false);
  }, [asset.id]);
  if (broken) return html`<${Gone}>Не удалось показать фото<//>`;
  return html`<span class=${cx('picture', contain && 'picture--contain')}>
    ${asset.thumbUrl && !ready ? html`<img class="picture__img" src=${asset.thumbUrl} alt="" draggable=${false} />` : null}
    <img
      class=${cx('picture__img', 'picture__img--full', ready && 'is-ready', ready && mayBeClear(asset) && 'is-clear')}
      src=${asset.url}
      alt=${altOf(asset)}
      decoding="async"
      draggable=${false}
      onLoad=${() => setReady(true)}
      onError=${() => setBroken(true)}
    />
  </span>`;
}

/** A player that looks like a picture until it is started. */
export function Clip({ asset, playerRef, autoPlay = false }) {
  const own = useRef(null);
  const ref = playerRef ?? own;
  const [started, setStarted] = useState(autoPlay);
  const [broken, setBroken] = useState(false);
  const start = () => {
    setStarted(true);
    ref.current.play().catch(() => {});
    ref.current.focus();
  };
  if (broken) return html`<${Gone} kind="video">Браузер не смог открыть это видео. Скачайте файл, чтобы посмотреть.<//>`;
  return html`<span class="clip">
    <video
      ref=${ref}
      class="clip__video"
      src=${asset.url}
      poster=${asset.thumbUrl ?? undefined}
      preload=${asset.thumbUrl ? 'none' : 'metadata'}
      controls=${started}
      autoplay=${autoPlay}
      playsinline
      aria-label=${altOf(asset)}
      onPlay=${() => setStarted(true)}
      onError=${() => setBroken(true)}
    />
    ${started
      ? null
      : html`<button type="button" class="clip__start" aria-label="Смотреть видео" onClick=${start}>
          <span class="clip__play"><${Icon} name="play" size=${30} /></span>
          ${asset.duration ? html`<span class="thumb__length numbers">${clock(asset.duration * 1000)}</span>` : null}
        </button>`}
  </span>`;
}
