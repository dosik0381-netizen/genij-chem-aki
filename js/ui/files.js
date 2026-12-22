/** Files in forms: tiles, uploads with progress, and the menu «откуда взять файл». */
import { useRef, useState } from '../../vendor/preact-hooks.js';
import { UPLOAD_MIMES } from '../../shared/options.js';
import { useAssets } from '../data.js';
import { cx, html } from '../html.js';
import { setState } from '../store.js';
import { uploadList, useUploads } from '../uploads.js';
import { Group } from './basics.js';
import { AssetPicker } from './asset-picker.js';
import { Icon } from './icons.js';
import { Menu } from './menu.js';
import { Thumb, altOf } from './picture.js';

/** Named types instead of "image/*": then an iPhone hands over a JPEG instead of its own HEIC. */
const ACCEPT = {
  image: [...UPLOAD_MIMES.image, 'image/avif', 'image/gif', 'image/bmp'].join(),
  video: UPLOAD_MIMES.video.join(),
};
const touch = matchMedia('(pointer: coarse)');
/** Value for `accept` of a file input. */
export const acceptOf = (kinds) => kinds.map((kind) => ACCEPT[kind]).join();

/**
 * Asks where to take a file from.
 * @param {{kinds:('image'|'video')[], room:number, onFiles:(files:File[]) => void, onPick:(assets:object[]) => void,
 *   allow?:(asset:object) => string|null, trigger:(props:object) => any}} props room = how many files still fit
 */
export function AttachMenu({ kinds, room, onFiles, onPick, allow, trigger }) {
  const [picking, setPicking] = useState(false);
  const device = useRef(null);
  const camera = useRef(null);
  const videos = kinds.includes('video');
  const photos = kinds.includes('image');
  const take = (event) => {
    onFiles([...event.currentTarget.files]);
    event.currentTarget.value = ''; // the same file may be chosen again later
  };
  const items = [
    { label: 'Из галереи', hint: 'то, что уже здесь', icon: 'gallery', onSelect: () => setPicking(true) },
    { label: 'С устройства', hint: photos && videos ? 'фото или видео' : videos ? 'видео' : 'фото', icon: 'upload', onSelect: () => device.current.click() },
    touch.matches && photos && { label: 'Снять камерой', icon: 'camera', onSelect: () => camera.current.click() },
  ];
  return html`<${Menu} title="Добавить файл" items=${items} trigger=${trigger} />
    <input ref=${device} type="file" hidden multiple=${room > 1} accept=${acceptOf(kinds)} onChange=${take} />
    <input ref=${camera} type="file" hidden accept="image/*" capture="environment" onChange=${take} />
    ${picking ? html`<${AssetPicker} kinds=${kinds} max=${Math.max(1, room)} allow=${allow} onDone=${onPick} onClose=${() => setPicking(false)} />` : null}`;
}

/** A chosen file; with `onRemove` it can be taken out of the form. */
export function FileTile({ asset, onRemove, siblings }) {
  const open = () => setState({ viewer: { ids: (siblings ?? [asset]).map(({ id }) => id), id: asset.id, place: { kind: 'form' } } });
  return html`<span class="file">
    <button type="button" class="file__picture" aria-label=${`Открыть: ${altOf(asset)}`} onClick=${open}><${Thumb} asset=${asset} /></button>
    ${onRemove ? html`<button type="button" class="file__remove" aria-label=${`Убрать: ${altOf(asset)}`} title="Убрать" onClick=${onRemove}><${Icon} name="close" size=${16} /></button>` : null}
  </span>`;
}

/** A file on its way to the server. */
export function UploadTile({ item, list }) {
  const failed = item.state === 'failed';
  const label = failed ? `Не загрузилось: ${item.name}. ${item.error}` : `Загружается: ${item.name}`;
  return html`<span class=${cx('file', failed && 'file--failed')} title=${label}>
    <span class="file__picture">
      ${item.kind === 'image'
        ? html`<img class="thumb__img" src=${item.preview} alt="" draggable=${false} />`
        : html`<span class="thumb__blank"><${Icon} name="video" size=${24} /></span>`}
      ${failed
        ? html`<button type="button" class="file__retry" aria-label=${`Повторить загрузку. ${item.error}`} onClick=${() => list.retry(item.key)}><${Icon} name="retry" size=${20} /></button>`
        : html`<span class="file__progress" role="progressbar" aria-label=${label} aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round(item.progress * 100)}>
            <i style=${{ width: `${Math.max(6, item.progress * 100)}%` }} />
          </span>`}
    </span>
    <button type="button" class="file__remove" aria-label=${`Убрать: ${item.name}`} title="Убрать" onClick=${() => list.remove(item.key)}><${Icon} name="close" size=${16} /></button>
  </span>`;
}

/**
 * A list of files in a form.
 * @param {{label:string, hint?:string, ids:string[], max:number, kinds?:string[], uploadsKey:string,
 *   change:(update:(ids:string[]) => string[]) => void, allow?:(asset:object) => string|null, addLabel?:string}} props
 *   `change` gets a function because an upload may finish after the form has been edited
 */
export function FilesField({ label, hint, ids, max, kinds = ['image'], uploadsKey, change, allow, addLabel = 'Добавить' }) {
  const uploads = useUploads(uploadList(uploadsKey, (asset) => change((now) => [...new Set([...now, asset.id])].slice(0, max))));
  const assets = useAssets(ids);
  const [over, setOver] = useState(false);
  const room = max - ids.length - uploads.items.length;
  const addFiles = (files) => uploads.add(files, { room: max - ids.length, kinds });
  const drop = {
    onDragOver: (event) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      setOver(true);
    },
    onDragLeave: (event) => !event.currentTarget.contains(event.relatedTarget) && setOver(false),
    onDrop: (event) => {
      event.preventDefault();
      event.stopPropagation();
      setOver(false);
      addFiles([...event.dataTransfer.files]);
    },
  };
  return html`<${Group} label=${label} hint=${hint} aside=${max > 1 && ids.length > 0 ? html`<span class="field__value numbers">${ids.length} из ${max}</span>` : null}>
    <div class=${cx('files', over && 'is-over')} ...${drop}>
      ${assets.map((asset) => html`<${FileTile} key=${asset.id} asset=${asset} siblings=${assets} onRemove=${() => change((now) => now.filter((id) => id !== asset.id))} />`)}
      ${uploads.items.map((item) => html`<${UploadTile} key=${item.key} item=${item} list=${uploads} />`)}
      ${room > 0
        ? html`<${AttachMenu}
            kinds=${kinds}
            room=${room}
            allow=${allow}
            onFiles=${addFiles}
            onPick=${(items) => change((now) => [...new Set([...now, ...items.map(({ id }) => id)])].slice(0, max))}
            trigger=${(props) => html`<button type="button" class="files__add" ...${props}><${Icon} name="plus" size=${22} /><span>${addLabel}</span></button>`}
          />`
        : null}
    </div>
  <//>`;
}
