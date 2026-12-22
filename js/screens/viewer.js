import { useEffect, useRef, useState } from '../../vendor/preact-hooks.js';
import { toggleFavorite } from '../actions.js';
import { loadGallery, useAsset } from '../data.js';
import { pinchOf, wheelZoom } from '../gestures.js';
import { cx, html } from '../html.js';
import { AssetActions } from '../job/asset-actions.js';
import { AssetFacts, useJobOf } from '../job/asset-info.js';
import { currentRoute, go } from '../router.js';
import { getState, setState, useStore } from '../store.js';
import { IconButton, Loading } from '../ui/basics.js';
import { Dialog } from '../ui/dialog.js';
import { Clip, Gone, Picture, Thumb, altOf, ratioOf } from '../ui/picture.js';

const SWIPE_SHARE = 0.18;
const SWIPE_MS = 180;
const ZOOM_MAX = 6;
const ZOOM_TAP = 2.5;
const DOUBLE_TAP_MS = 300;

/** Files on the full screen. Lives once at the root; opened with `setState({ viewer })`. */
export function ViewerHost() {
  const viewer = useStore((s) => s.viewer);
  return viewer ? html`<${Viewer} viewer=${viewer} />` : null;
}

function close() {
  setState({ viewer: null });
  const { screen, id } = currentRoute();
  if (screen === 'gallery' && id) go('/gallery', { replace: true });
}

function Viewer({ viewer }) {
  const { id, place } = viewer;
  const gone = useStore((s) => s.gone);
  const gallery = useStore((s) => (place.kind === 'gallery' ? s.gallery : null));
  const wide = useMedia('(min-width: 1024px)');
  const player = useRef(null);
  const opened = useRef(id);

  // The gallery list grows while the person looks through it.
  const known = gallery?.ids?.includes(id) ? gallery.ids : viewer.ids;
  const ids = known.filter((item) => !gone[item] || item === id);
  const at = ids.indexOf(id);
  const { asset } = useAsset(id);
  const job = useJobOf(asset);
  const show = (next) => next && setState({ viewer: { ...viewer, id: next } });

  useEffect(() => {
    if (gallery?.nextBefore && !gallery.loading && at > ids.length - 6) loadGallery({ filter: gallery.filter, q: gallery.q, more: true }).catch(() => {});
  }, [at]);

  const onKeyDown = (event) => {
    if (event.target.matches('video, input, textarea') || event.target.closest('dialog') !== event.currentTarget.closest('dialog')) return;
    if (event.key === 'ArrowLeft') show(ids[at - 1]);
    if (event.key === 'ArrowRight') show(ids[at + 1]);
  };
  const afterDelete = () => (ids[at + 1] || ids[at - 1] ? show(ids[at + 1] ?? ids[at - 1]) : close());
  const actions = asset && place.kind !== 'form' ? html`<${AssetActions} key=${asset.id} asset=${asset} place=${place} job=${job} playerRef=${player} onDeleted=${afterDelete} />` : null;

  return html`<${Dialog} bare size="full" title="Просмотр" class="viewer dark" onClose=${close}>
    <div class="viewer__layout" onKeyDown=${onKeyDown}>
      <header class="viewer__head">
        <${IconButton} icon="close" label="Закрыть" autofocus onClick=${close} />
        <p class="viewer__count numbers">${ids.length > 1 ? `${at + 1} из ${ids.length}${gallery?.nextBefore ? ' и больше' : ''}` : ''}</p>
        ${asset && place.kind !== 'form'
          ? html`<${IconButton} icon=${asset.favorite ? 'heart-on' : 'heart'} label=${asset.favorite ? 'Убрать из избранного' : 'В избранное'} active=${asset.favorite} aria-pressed=${asset.favorite} onClick=${() => toggleFavorite(asset)} />`
          : null}
      </header>
      <${Stage} ids=${ids} at=${at} onMove=${(step) => show(ids[at + step])} player=${player} autoPlay=${opened.current === id} />
      ${ids[at - 1] ? html`<${IconButton} icon="chevron-left" label="Предыдущий файл" class="viewer__arrow viewer__arrow--left" onClick=${() => show(ids[at - 1])} />` : null}
      ${ids[at + 1] ? html`<${IconButton} icon="chevron-right" label="Следующий файл" class="viewer__arrow viewer__arrow--right" onClick=${() => show(ids[at + 1])} />` : null}
      ${actions ? html`<aside class="viewer__panel" aria-label="Действия">${actions}${wide ? html`<${AssetFacts} asset=${asset} />` : null}</aside>` : null}
    </div>
  <//>`;
}

/** The file with its neighbours: swipe to change, pinch, wheel or double tap to enlarge. */
function Stage({ ids, at, onMove, player, autoPlay }) {
  const stage = useRef(null);
  const track = useRef(null);
  const view = useRef({ scale: 1, x: 0, y: 0 });
  const hand = useRef({ pointers: new Map(), start: null, dx: 0, pinch: null, tapAt: 0, moved: false });
  const id = ids[at];
  const latest = useRef(null);
  latest.current = { ids, at, onMove };

  const apply = () => {
    const { scale, x, y } = view.current;
    const picture = track.current.querySelector('.slide.is-current .picture');
    if (picture) picture.style.transform = scale === 1 ? '' : `translate(${x}px, ${y}px) scale(${scale})`;
    stage.current.classList.toggle('is-zoomed', scale > 1);
  };
  const limit = () => {
    const now = view.current;
    const box = stage.current.getBoundingClientRect();
    const asset = getState().assets[id];
    const ratio = asset ? ratioOf(asset) : 1;
    const width = Math.min(box.width, box.height * ratio) * now.scale;
    const height = (width / ratio) || box.height;
    const [roomX, roomY] = [Math.max(0, (width - box.width) / 2), Math.max(0, (height - box.height) / 2)];
    now.x = Math.min(roomX, Math.max(-roomX, now.x));
    now.y = Math.min(roomY, Math.max(-roomY, now.y));
    apply();
  };
  const zoomAt = (scale, clientX, clientY) => {
    if (getState().assets[id]?.kind !== 'image') return;
    const now = view.current;
    const box = stage.current.getBoundingClientRect();
    const [x, y] = [clientX - box.left - box.width / 2, clientY - box.top - box.height / 2];
    const next = Math.min(ZOOM_MAX, Math.max(1, scale));
    now.x = x - ((x - now.x) * next) / now.scale;
    now.y = y - ((y - now.y) * next) / now.scale;
    now.scale = next;
    limit();
  };
  const latestZoom = useRef(zoomAt);
  latestZoom.current = zoomAt;

  useEffect(() => {
    view.current = { scale: 1, x: 0, y: 0 };
    apply();
  }, [id]);
  useEffect(() => {
    const box = stage.current;
    const onWheel = (event) => {
      event.preventDefault();
      latestZoom.current(view.current.scale * wheelZoom(event), event.clientX, event.clientY);
    };
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => box.removeEventListener('wheel', onWheel);
  }, []);

  const slide = (dx) => (track.current.style.transform = dx ? `translateX(${dx}px)` : '');
  const finishSwipe = () => {
    const { dx } = hand.current;
    const width = stage.current.clientWidth;
    const step = Math.abs(dx) > width * SWIPE_SHARE ? -Math.sign(dx) : 0;
    const possible = step && ids[at + step];
    track.current.style.transition = `transform ${SWIPE_MS}ms ease-out`;
    slide(possible ? -step * width : 0);
    setTimeout(() => {
      if (!track.current) return;
      track.current.style.transition = '';
      slide(0);
      if (possible) latest.current.onMove(step);
    }, SWIPE_MS);
  };

  const onPointerDown = (event) => {
    const button = event.target.closest('button');
    if ((button && !button.matches('.clip__start')) || (event.target.matches('video') && event.target.controls)) return;
    const now = hand.current;
    now.pointers.set(event.pointerId, event);
    if (now.pointers.size === 1) {
      now.start = event;
      now.dx = 0;
      now.moved = false;
    } else if (now.pointers.size === 2) {
      slide(0);
      now.dx = 0;
      now.pinch = pinchOf(now.pointers);
    }
  };
  const onPointerMove = (event) => {
    const now = hand.current;
    const previous = now.pointers.get(event.pointerId);
    if (!previous) return;
    now.pointers.set(event.pointerId, event);
    if (now.pinch && now.pointers.size === 2) {
      const next = pinchOf(now.pointers);
      zoomAt((view.current.scale * next.distance) / now.pinch.distance, next.x, next.y);
      now.pinch = next;
      now.moved = true;
      return;
    }
    const [dx, dy] = [event.clientX - now.start.clientX, event.clientY - now.start.clientY];
    if (Math.hypot(dx, dy) > 6) {
      now.moved = true;
      stage.current.setPointerCapture(event.pointerId);
    }
    if (view.current.scale > 1) {
      view.current.x += event.clientX - previous.clientX;
      view.current.y += event.clientY - previous.clientY;
      limit();
    } else if (event.pointerType !== 'mouse' && now.moved && Math.abs(dx) > Math.abs(dy)) {
      // At the ends of the list the page gives way only a little.
      now.dx = ids[at - Math.sign(dx)] ? dx : dx / 4;
      slide(now.dx);
    }
  };
  const onPointerUp = (event) => {
    const now = hand.current;
    if (!now.pointers.delete(event.pointerId)) return;
    if (now.pointers.size > 0) return;
    now.pinch = null;
    if (now.dx) finishSwipe();
    else if (!now.moved && event.pointerType === 'touch') {
      const time = Date.now();
      if (time - now.tapAt < DOUBLE_TAP_MS) toggleZoom(event);
      now.tapAt = time;
    }
    now.dx = 0;
  };
  const toggleZoom = (event) => zoomAt(view.current.scale > 1 ? 1 : ZOOM_TAP, event.clientX, event.clientY);

  return html`<div
    class="viewer__stage"
    ref=${stage}
    onPointerDown=${onPointerDown}
    onPointerMove=${onPointerMove}
    onPointerUp=${onPointerUp}
    onPointerCancel=${onPointerUp}
    onDblClick=${(event) => !event.target.closest('button') && matchMedia('(pointer: fine)').matches && toggleZoom(event)}
  >
    <div class="viewer__track" ref=${track}>
      ${[-1, 0, 1].map((step) => ids[at + step] && html`<${Slide} key=${ids[at + step]} id=${ids[at + step]} step=${step} player=${player} autoPlay=${autoPlay} />`)}
    </div>
  </div>`;
}

function Slide({ id, step, player, autoPlay }) {
  const { asset, gone } = useAsset(id);
  const current = step === 0;
  const body = gone
    ? html`<${Gone} />`
    : !asset
      ? html`<${Loading} />`
      : asset.kind === 'image'
        ? html`<${Picture} asset=${asset} contain />`
        : current
          ? html`<${Clip} asset=${asset} playerRef=${player} autoPlay=${autoPlay} />`
          : html`<${Thumb} asset=${asset} />`;
  return html`<figure class=${cx('slide', current && 'is-current')} style=${{ left: `${step * 100}%`, '--ratio': asset ? ratioOf(asset) : 1 }} aria-hidden=${current ? undefined : 'true'} aria-label=${asset ? altOf(asset) : undefined}>${body}</figure>`;
}

function useMedia(query) {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const media = matchMedia(query);
    const update = () => setMatches(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}
