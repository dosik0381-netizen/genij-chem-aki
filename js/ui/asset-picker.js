import { useRef, useState } from '../../vendor/preact-hooks.js';
import { useAssetPages, useNearEnd } from '../data.js';
import { cx, html } from '../html.js';
import { getState, useStore } from '../store.js';
import { files as countFiles } from '../text.js';
import { Button, Empty, ErrorNotice, Loading, Segmented } from './basics.js';
import { Dialog } from './dialog.js';
import { FocusFrame } from './frame.js';
import { Icon } from './icons.js';
import { Thumb, altOf } from './picture.js';

const FILTERS = {
  image: [
    { id: 'image', label: 'Все' },
    { id: 'favorite', label: 'Избранные' },
    { id: 'upload', label: 'Загруженные' },
  ],
  any: [
    { id: 'all', label: 'Все' },
    { id: 'image', label: 'Фото' },
    { id: 'video', label: 'Видео' },
    { id: 'favorite', label: 'Избранное' },
  ],
};

/**
 * Choose files that are already in the gallery.
 * @param {{kinds:('image'|'video')[], max:number, onDone:(assets:object[]) => void, onClose:() => void,
 *   allow?:(asset:object) => string|null}} props `allow` returns the reason why a file cannot be used
 */
export function AssetPicker({ kinds, max, onDone, onClose, allow = () => null }) {
  const onlyPhotos = !kinds.includes('video');
  const filters = onlyPhotos ? FILTERS.image : FILTERS.any;
  const [filter, setFilter] = useState(filters[0].id);
  const [chosen, setChosen] = useState([]);
  const { ids, nextBefore, loading, error, load } = useAssetPages(filter);
  const assets = useStore((s) => s.assets);
  const end = useRef(null);
  useNearEnd(end, () => !loading && load({ more: true }), Boolean(nextBefore) && !loading && !error);

  const items = (ids ?? []).map((id) => assets[id]).filter((asset) => asset && kinds.includes(asset.kind));
  const finish = (list) => {
    onDone(list.map((id) => getState().assets[id]).filter(Boolean));
    onClose();
  };
  const toggle = (id) => {
    if (max === 1) return finish([id]);
    return setChosen(chosen.includes(id) ? chosen.filter((item) => item !== id) : [...chosen, id].slice(0, max));
  };

  return html`<${Dialog}
    title="Выбор из галереи"
    size="l"
    onClose=${onClose}
    footer=${max > 1
      ? html`<${Button} onClick=${onClose}>Отмена<//>
          <${Button} kind="primary" disabled=${chosen.length === 0} onClick=${() => finish(chosen)}>
            ${chosen.length ? `Добавить ${countFiles(chosen.length)}` : 'Добавить'}
          <//>`
      : null}
  >
    <${Segmented} compact label="Что показать" options=${filters} value=${filter} onChange=${setFilter} />
    ${items.length === 0 && loading ? html`<${Loading} />` : null}
    ${items.length === 0 && !loading && !error ? html`<${Empty} small title="Здесь пусто">${EMPTY[filter] ?? 'Файлы появятся после первой генерации или загрузки.'}<//>` : null}
    <div class="picks">
      ${items.map((asset) => {
        const at = chosen.indexOf(asset.id);
        const reason = allow(asset);
        return html`<button
          key=${asset.id}
          type="button"
          class="picks__item"
          aria-pressed=${at >= 0}
          aria-label=${reason ? `${altOf(asset)}. ${reason}` : undefined}
          title=${reason ?? undefined}
          disabled=${Boolean(reason) || (at < 0 && max > 1 && chosen.length >= max)}
          onClick=${() => toggle(asset.id)}
        >
          <${Thumb} asset=${asset} />
          ${reason ? html`<span class="picks__reason">${reason}</span>` : null}
          ${at >= 0 ? html`<${FocusFrame} /><span class="picks__mark numbers">${at + 1}</span>` : null}
        </button>`;
      })}
    </div>
    ${error ? html`<${ErrorNotice} error=${error} onRetry=${() => load({ more: Boolean(ids) })} />` : null}
    <div ref=${end} class=${cx('picks__end', loading && items.length > 0 && 'is-loading')}>${loading && items.length > 0 ? html`<${Icon} name="clock" size=${20} /> Загружаю ещё` : null}</div>
  <//>`;
}

const EMPTY = {
  favorite: 'Отмечайте файлы сердечком, и они появятся здесь.',
  upload: 'Здесь будут фото, которые вы загрузили.',
};
