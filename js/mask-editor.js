/**
 * Paint the area of a photo that has to change. Strokes are kept as lines in the
 * pixels of the photo, so the mask is exact whatever the size of the screen.
 */
import { useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact-hooks.js';
import * as api from './api.js';
import { pinchOf, wheelZoom } from './gestures.js';
import { html } from './html.js';
import { toBlob } from './media.js';
import { putAssets } from './store.js';
import { Button, ErrorNotice, IconButton, Segmented } from './ui/basics.js';
import { ask, Dialog } from './ui/dialog.js';

const TOOLS = [
  { id: 'paint', label: 'Кисть', icon: 'brush' },
  { id: 'erase', label: 'Ластик', icon: 'eraser' },
];
const ZOOM_MAX = 8;
const OVERLAY_SIDE = 1600; // the picture of the mask on the screen does not need every pixel
const PINCH_STARTS_PX = 6;

/** @param {{asset:object, onDone:(maskId:string) => void, onClose:() => void}} props */
export function MaskEditor({ asset, onDone, onClose }) {
  const { width, height } = asset;
  const [tool, setTool] = useState('paint');
  const [size, setSize] = useState(8); // brush width, percent of the shorter side
  const [strokes, setStrokes] = useState([]);
  const [saving, setSaving] = useState({ busy: false, error: null });
  const stage = useRef(null);
  const overlay = useRef(null);
  const cursor = useRef(null);
  const view = useRef({ scale: 1, x: 0, y: 0, fit: 1 });
  const gesture = useRef({ pointers: new Map(), stroke: null, pinch: null, pan: null });

  const overlayScale = Math.min(1, OVERLAY_SIDE / Math.max(width, height));
  const brush = Math.max(4, (Math.min(width, height) * size) / 100);
  const latestBrush = useRef(brush);
  latestBrush.current = brush;

  /* Drawing */

  const redraw = (list) => {
    const context = overlay.current.getContext('2d');
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, overlay.current.width, overlay.current.height);
    context.setTransform(overlayScale, 0, 0, overlayScale, 0, 0);
    const color = getComputedStyle(overlay.current).color;
    for (const stroke of list) drawStroke(context, stroke, color);
  };
  useLayoutEffect(() => redraw(strokes), [strokes]);

  /* The picture fits the window at first; then it can be enlarged and moved */

  const place = () => {
    const { scale, x, y, fit } = view.current;
    const box = stage.current;
    const sheet = box.firstElementChild;
    sheet.style.width = `${width * fit}px`;
    sheet.style.height = `${height * fit}px`;
    sheet.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    cursor.current.style.width = `${latestBrush.current * fit * scale}px`;
    cursor.current.style.height = `${latestBrush.current * fit * scale}px`;
  };
  const limit = () => {
    const now = view.current;
    const box = stage.current.getBoundingClientRect();
    now.scale = Math.min(ZOOM_MAX, Math.max(1, now.scale));
    const free = (room, side) => (side <= room ? [(room - side) / 2, (room - side) / 2] : [room - side, 0]);
    const [minX, maxX] = free(box.width, width * now.fit * now.scale);
    const [minY, maxY] = free(box.height, height * now.fit * now.scale);
    now.x = Math.min(maxX, Math.max(minX, now.x));
    now.y = Math.min(maxY, Math.max(minY, now.y));
    place();
  };
  const zoomAt = (factor, clientX, clientY) => {
    const now = view.current;
    const box = stage.current.getBoundingClientRect();
    const [x, y] = [(clientX ?? box.left + box.width / 2) - box.left, (clientY ?? box.top + box.height / 2) - box.top];
    const next = Math.min(ZOOM_MAX, Math.max(1, now.scale * factor));
    now.x = x - ((x - now.x) * next) / now.scale;
    now.y = y - ((y - now.y) * next) / now.scale;
    now.scale = next;
    limit();
  };
  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect }]) => {
      view.current.fit = Math.min(contentRect.width / width, contentRect.height / height);
      limit();
    });
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, []);
  useEffect(place, [brush]);

  // Preact adds passive wheel listeners, but the page must not scroll or zoom here.
  useEffect(() => {
    const box = stage.current;
    const onWheel = (event) => {
      event.preventDefault();
      zoomAt(wheelZoom(event), event.clientX, event.clientY);
    };
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => box.removeEventListener('wheel', onWheel);
  }, []);

  const toPhoto = ({ clientX, clientY }) => {
    const box = stage.current.getBoundingClientRect();
    const { scale, x, y, fit } = view.current;
    return [(clientX - box.left - x) / (fit * scale), (clientY - box.top - y) / (fit * scale)];
  };

  /* One finger paints, two fingers move and enlarge */

  const onPointerDown = (event) => {
    const now = gesture.current;
    stage.current.setPointerCapture(event.pointerId);
    now.pointers.set(event.pointerId, event);
    if (now.pointers.size === 2) {
      now.stroke = null;
      now.pinch = pinchOf(now.pointers);
      redraw(strokes);
    } else if (event.button === 1) now.pan = event;
    else if (now.pointers.size === 1 && event.button === 0) {
      now.stroke = { points: [toPhoto(event)], size: brush, erase: tool === 'erase' };
      redraw([...strokes, now.stroke]);
    }
  };
  const onPointerMove = (event) => {
    const now = gesture.current;
    moveCursor(event);
    if (!now.pointers.has(event.pointerId)) return;
    const previous = now.pointers.get(event.pointerId);
    now.pointers.set(event.pointerId, event);
    if (now.pinch && now.pointers.size === 2) {
      const next = pinchOf(now.pointers);
      if (Math.abs(next.distance - now.pinch.distance) > PINCH_STARTS_PX || now.pinch.started) {
        zoomAt(next.distance / now.pinch.distance, next.x, next.y);
        next.started = true;
      } else next.distance = now.pinch.distance;
      view.current.x += next.x - now.pinch.x;
      view.current.y += next.y - now.pinch.y;
      now.pinch = next;
      limit();
    } else if (now.pan) {
      view.current.x += event.clientX - previous.clientX;
      view.current.y += event.clientY - previous.clientY;
      limit();
    } else if (now.stroke) {
      const from = now.stroke.points.length - 1;
      for (const step of event.getCoalescedEvents?.() ?? [event]) now.stroke.points.push(toPhoto(step));
      const context = overlay.current.getContext('2d');
      drawStroke(context, { ...now.stroke, points: now.stroke.points.slice(from) }, getComputedStyle(overlay.current).color);
    }
  };
  const onPointerUp = (event) => {
    const now = gesture.current;
    now.pointers.delete(event.pointerId);
    if (now.stroke) setStrokes((list) => [...list, gestureStroke(now)]);
    if (now.pointers.size === 0) now.pinch = null;
    now.pan = null;
  };
  const moveCursor = ({ clientX, clientY, pointerType }) => {
    const box = stage.current.getBoundingClientRect();
    cursor.current.hidden = pointerType === 'touch';
    cursor.current.style.translate = `${clientX - box.left}px ${clientY - box.top}px`;
  };

  /* Buttons and keys */

  const undo = () => setStrokes((list) => list.slice(0, -1));
  const onKeyDown = (event) => {
    if ((event.ctrlKey || event.metaKey) && event.code === 'KeyZ') {
      event.preventDefault();
      undo();
    } else if (event.key === '[') setSize((value) => Math.max(1, value - 1));
    else if (event.key === ']') setSize((value) => Math.min(40, value + 1));
  };
  const mayClose = () =>
    strokes.length === 0 || ask({ title: 'Закрыть без сохранения?', text: 'Закрашенное место не сохранится.', confirm: 'Закрыть', danger: true });
  const save = async () => {
    setSaving({ busy: true, error: null });
    try {
      const blob = await maskBlob(strokes, { width, height });
      const { asset: mask } = await api.uploadAsset(blob, { name: 'Выделение', width, height, origin: 'mask' });
      putAssets([mask]);
      onDone(mask.id);
      onClose();
    } catch (error) {
      setSaving({ busy: false, error });
    }
  };

  return html`<${Dialog} bare size="full" title="Закрасить место" class="painter" mayClose=${mayClose} onClose=${onClose}>
    <header class="painter__head">
      <${IconButton} icon="close" label="Закрыть" onClick=${async () => (await mayClose()) && onClose()} />
      <h2 class="painter__title">Закрасьте то, что нужно изменить</h2>
      <${Button} kind="primary" size="s" busy=${saving.busy} disabled=${!strokes.some((stroke) => !stroke.erase)} onClick=${save}>Готово<//>
    </header>
    <div
      class="painter__stage"
      ref=${stage}
      tabindex="0"
      role="application"
      aria-label="Фото. Закрашивайте мышью или пальцем, колесо или два пальца меняют масштаб"
      onKeyDown=${onKeyDown}
      onPointerDown=${onPointerDown}
      onPointerMove=${onPointerMove}
      onPointerUp=${onPointerUp}
      onPointerCancel=${onPointerUp}
      onPointerLeave=${() => (cursor.current.hidden = true)}
    >
      <div class="painter__sheet">
        <img src=${asset.url} alt="" draggable=${false} />
        <canvas ref=${overlay} width=${Math.round(width * overlayScale)} height=${Math.round(height * overlayScale)} />
      </div>
      <span class="painter__cursor" ref=${cursor} hidden />
    </div>
    <footer class="painter__foot">
      ${saving.error ? html`<${ErrorNotice} error=${saving.error} onRetry=${save} />` : null}
      <div class="painter__tools">
        <${Segmented} label="Инструмент" options=${TOOLS} value=${tool} onChange=${setTool} />
        <label class="painter__size">
          <span class="visually-hidden">Размер кисти</span>
          <i class="painter__dot painter__dot--small" />
          <input class="slider" type="range" min="1" max="40" value=${size} style=${{ '--share': `${((size - 1) / 39) * 100}%` }} aria-valuetext=${`${size}% ширины`} onInput=${(event) => setSize(Number(event.currentTarget.value))} />
          <i class="painter__dot" />
        </label>
        <span class="painter__buttons">
          <${IconButton} icon="undo" label="Отменить последний мазок" disabled=${strokes.length === 0} onClick=${undo} />
          <${IconButton} icon="trash" label="Стереть всё" disabled=${strokes.length === 0} onClick=${() => setStrokes([])} />
          <${IconButton} icon="zoom-out" label="Отдалить" onClick=${() => zoomAt(1 / 1.5)} />
          <${IconButton} icon="zoom-in" label="Приблизить" onClick=${() => zoomAt(1.5)} />
        </span>
      </div>
    </footer>
  <//>`;
}

function gestureStroke(now) {
  const { stroke } = now;
  now.stroke = null;
  return stroke;
}

function drawStroke(context, { points, size, erase }, color) {
  context.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
  context.strokeStyle = color;
  context.fillStyle = color;
  context.lineWidth = size;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.beginPath();
  if (points.length === 1) {
    context.arc(points[0][0], points[0][1], size / 2, 0, Math.PI * 2);
    context.fill();
    return;
  }
  points.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
  context.stroke();
}

/** White where the photo may change, black elsewhere, nothing in between: the model expects exactly that. */
async function maskBlob(strokes, { width, height }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  for (const stroke of strokes) drawStroke(context, stroke, '#fff');
  const image = context.getImageData(0, 0, width, height);
  const { data } = image;
  let white = 0;
  for (let i = 0; i < data.length; i += 4) {
    const value = data[i + 3] > 127 ? 255 : 0;
    white += value;
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
    data[i + 3] = 255;
  }
  if (white === 0) throw new Error('Ничего не закрашено. Проведите кистью по фото.');
  context.putImageData(image, 0, 0);
  return toBlob(canvas, 'image/png');
}
