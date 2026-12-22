import { useEffect, useLayoutEffect, useMemo, useRef, useState } from '../../vendor/preact-hooks.js';
import { LIMITS } from '../../shared/options.js';
import { deleteAssets, downloadAssets } from '../actions.js';
import { loadGallery, useLoad, useNearEnd } from '../data.js';
import { masonry } from '../gallery-layout.js';
import { cx, html } from '../html.js';
import { continueInChat } from '../job/places.js';
import { go } from '../router.js';
import { setState, useStore } from '../store.js';
import { files as countFiles } from '../text.js';
import { UploadTile, acceptOf } from '../ui/files.js';
import { uploadList, useUploads } from '../uploads.js';
import { Button, Empty, ErrorNotice, IconButton, Loading } from '../ui/basics.js';
import { FocusFrame } from '../ui/frame.js';
import { Icon } from '../ui/icons.js';
import { Thumb, altOf, ratioOf } from '../ui/picture.js';
import { Page } from './page.js';

const FILTERS = [
  { id: 'all', label: 'Все' },
  { id: 'image', label: 'Фото' },
  { id: 'video', label: 'Видео' },
  { id: 'favorite', label: 'Избранное' },
  { id: 'upload', label: 'Загруженные' },
];
const EMPTY = {
  all: ['Пока пусто', 'Здесь будут все фото и видео, которые вы сделаете или загрузите.'],
  image: ['Фото пока нет', 'Попросите ассистента нарисовать что-нибудь или загрузите свои снимки.'],
  video: ['Видео пока нет', 'Сделайте первое в чате или в студии.'],
  favorite: ['В избранном пусто', 'Отмечайте удачные работы сердечком, и они соберутся здесь.'],
  upload: ['Загруженных файлов нет', 'Здесь будут снимки и видео, которые вы добавили сами.'],
};
const LONG_PRESS_MS = 450;

export function GalleryScreen() {
  const gallery = useStore((s) => s.gallery);
  const assets = useStore((s) => s.assets);
  const [filter, setFilter] = useState(gallery?.filter ?? 'all');
  const [typed, setTyped] = useState(gallery?.q ?? '');
  const q = useSettled(typed.trim(), 300);
  const { loading, error, reload } = useLoad(() => loadGallery({ filter, q }), [filter, q]);
  const [moreError, setMoreError] = useState(null);
  const [chosen, setChosen] = useState(null); // null = not choosing, otherwise ids
  const [searching, setSearching] = useState(Boolean(gallery?.q));
  const end = useRef(null);
  const search = useRef(null);
  const uploads = useUploads(uploadList('gallery', () => {}));

  const loadMore = () => loadGallery({ filter, q, more: true }).then(() => setMoreError(null), setMoreError);
  useNearEnd(end, loadMore, Boolean(gallery?.nextBefore) && !gallery.loading && !moreError);

  const fresh = gallery?.filter === filter && gallery.q === q;
  const items = useMemo(() => (fresh ? (gallery.ids ?? []) : []).map((id) => assets[id]).filter(Boolean), [gallery, assets, fresh]);
  const picked = (chosen ?? []).map((id) => assets[id]).filter(Boolean);
  const open = (asset) => setState({ viewer: { ids: items.map(({ id }) => id), id: asset.id, place: { kind: 'gallery' } } });
  const toggle = (asset) => setChosen((now) => ((now ?? []).includes(asset.id) ? now.filter((id) => id !== asset.id) : [...(now ?? []), asset.id]));
  const addFiles = (files) => uploads.add(files);
  const toggleSearch = () => {
    if (searching) setTyped('');
    setSearching(!searching);
  };
  useEffect(() => {
    if (searching && !typed) search.current.focus();
  }, [searching]);

  const actions = chosen
    ? html`<${Button} kind="quiet" size="s" onClick=${() => setChosen(null)}>Отмена<//>`
    : html`
        <${IconButton} icon="search" label=${searching ? 'Закрыть поиск' : 'Поиск'} active=${searching} aria-expanded=${searching} class="gallery__find" onClick=${toggleSearch} />
        <${UploadButton} onFiles=${addFiles} />
        ${items.length ? html`<${IconButton} icon="check" label="Выбрать несколько" onClick=${() => setChosen([])} />` : null}
      `;
  const foot = chosen
    ? html`<div class="gallery__bar" role="toolbar" aria-label="Действия с выбранными">
        <${Button} icon="chat" disabled=${!picked.length || picked.length > LIMITS.attachmentsMax} onClick=${() => continueInChat(null, picked)}>В чат<//>
        <${Button} icon="download" disabled=${!picked.length} onClick=${() => downloadAssets(picked)}>Скачать<//>
        <${Button} icon="trash" kind="danger" disabled=${!picked.length} onClick=${async () => (await deleteAssets(picked)) && setChosen(null)}>Удалить<//>
      </div>`
    : null;

  return html`<${Page} class="gallery" title=${chosen ? (chosen.length ? `Выбрано: ${countFiles(chosen.length)}` : 'Выберите файлы') : 'Галерея'} actions=${actions} foot=${foot}>
    <div class="gallery__inner">
      <div class="gallery__filters">
        <label class=${cx('search', searching && 'is-open')}>
          <${Icon} name="search" size=${20} />
          <span class="visually-hidden">Поиск по описаниям</span>
          <input ref=${search} type="search" placeholder="Поиск по описаниям" value=${typed} maxlength="200" onInput=${(event) => setTyped(event.currentTarget.value)} />
        </label>
        <div class="gallery__chips" role="group" aria-label="Что показать">
          ${FILTERS.map(
            (item) => html`<button key=${item.id} type="button" class=${cx('chip', filter === item.id && 'is-active')} aria-pressed=${filter === item.id} onClick=${() => setFilter(item.id)}>${item.label}</button>`,
          )}
        </div>
      </div>
      ${uploads.items.length ? html`<div class="files">${uploads.items.map((item) => html`<${UploadTile} key=${item.key} item=${item} list=${uploads} />`)}</div>` : null}
      ${items.length ? html`<${Wall} items=${items} chosen=${chosen} onOpen=${chosen ? toggle : open} onLongPress=${toggle} />` : null}
      ${items.length === 0 && error ? html`<${ErrorNotice} error=${error} onRetry=${reload} />` : null}
      ${items.length === 0 && loading && !error ? html`<${Loading} />` : null}
      ${items.length === 0 && !loading && !error ? html`<${Nothing} filter=${filter} q=${q} />` : null}
      ${moreError ? html`<${ErrorNotice} error=${moreError} onRetry=${loadMore} />` : null}
      <div ref=${end}>${items.length && gallery?.loading && gallery.nextBefore ? html`<${Loading} label="Загружаю ещё" />` : null}</div>
    </div>
  <//>`;
}

function UploadButton({ onFiles }) {
  const input = useRef(null);
  const take = (event) => {
    onFiles([...event.currentTarget.files]);
    event.currentTarget.value = '';
  };
  return html`<${IconButton} icon="upload" label="Загрузить свои файлы" onClick=${() => input.current.click()} />
    <input ref=${input} type="file" hidden multiple accept=${acceptOf(['image', 'video'])} onChange=${take} />`;
}

function Nothing({ filter, q }) {
  if (q) return html`<${Empty} title="Ничего не нашлось">Поиск смотрит названия и описания. Попробуйте другое слово.<//>`;
  const [title, text] = EMPTY[filter];
  return html`<${Empty} title=${title} action=${filter === 'upload' ? null : html`<${Button} kind="primary" onClick=${() => go('/chat')}>Открыть чат<//>`}>${text}<//>`;
}

function Wall({ items, chosen, onOpen, onLongPress }) {
  const ref = useRef(null);
  const width = useWidth(ref);
  const layout = useMemo(() => masonry(items.map((asset) => ({ id: asset.id, ratio: ratioOf(asset) })), { width, column: width < 700 ? 170 : 240, gap: width < 700 ? 8 : 12 }), [items, width]);
  const byId = new Map(items.map((asset) => [asset.id, asset]));
  return html`<div class="wall" ref=${ref} style=${{ height: `${layout.height}px` }}>
    ${layout.items.map(({ id, ...box }) => html`<${Tile} key=${id} asset=${byId.get(id)} box=${box} choosing=${Boolean(chosen)} chosen=${chosen?.includes(id)} onOpen=${onOpen} onLongPress=${onLongPress} />`)}
  </div>`;
}

function Tile({ asset, box, choosing, chosen, onOpen, onLongPress }) {
  const press = useRef({ timer: 0, done: false });
  const start = (event) => {
    if (event.pointerType !== 'touch') return;
    press.current.done = false;
    press.current.timer = setTimeout(() => {
      press.current.done = true;
      onLongPress(asset);
    }, LONG_PRESS_MS);
  };
  const cancel = () => clearTimeout(press.current.timer);
  const click = () => {
    // The finger that chose the picture by a long press also sends a click.
    if (press.current.done) press.current.done = false;
    else onOpen(asset);
  };
  return html`<button
    type="button"
    class=${cx('tile', chosen && 'is-chosen')}
    style=${{ left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` }}
    aria-pressed=${choosing ? Boolean(chosen) : undefined}
    aria-label=${`${choosing ? 'Выбрать' : 'Открыть'}: ${altOf(asset)}`}
    onClick=${click}
    onPointerDown=${start}
    onPointerUp=${cancel}
    onPointerCancel=${cancel}
    onPointerLeave=${cancel}
    onContextMenu=${(event) => press.current.done && event.preventDefault()}
  >
    <${Thumb} asset=${asset} />
    ${asset.favorite ? html`<${Icon} name="heart-on" size=${18} class="tile__heart" />` : null}
    ${chosen ? html`<${FocusFrame} /><span class="tile__check"><${Icon} name="check" size=${16} /></span>` : null}
  </button>`;
}

function useWidth(ref) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    setWidth(ref.current.clientWidth);
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return width;
}

/** The value after the person has stopped typing. */
function useSettled(value, pause) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), pause);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}
