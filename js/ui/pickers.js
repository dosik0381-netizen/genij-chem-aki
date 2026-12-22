/** Choices that are easier to see than to read: format, quality, style, characters. */
import { useId, useState } from '../../vendor/preact-hooks.js';
import { CHARACTER_KINDS } from '../../shared/options.js';
import { loadCharacters, loadStyles, useAsset, useLoad } from '../data.js';
import { hasSmartBrain } from '../engine.js';
import { html } from '../html.js';
import { setState, useStore } from '../store.js';
import { Button, Empty, ErrorNotice, Group, IconButton, Loading, Segmented } from './basics.js';
import { Dialog } from './dialog.js';
import { FocusFrame } from './frame.js';
import { Icon } from './icons.js';
import { Thumb } from './picture.js';

const CHARACTERS_MAX = 4;
const SHAPE_SIDE = 30;
/** One word for each format, shown under its numbers. */
const ASPECT_WORDS = {
  '1:1': 'Квадрат', '4:5': 'Лента', '3:4': 'Товар', '2:3': 'Плакат', '9:16': 'Сторис', '5:4': 'Печать', '4:3': 'Слайд',
  '3:2': 'Камера', '16:9': 'Экран', '21:9': 'Кино', '1:4': 'Узкая', '4:1': 'Шапка', '1:8': 'Полоса', '8:1': 'Растяжка',
};

/**
 * Formats as small drawn rectangles.
 * @param {{label:string, options:{id:string, label:string, hint:string}[], value:string|null, auto?:string,
 *   onChange:(id:string|null) => void}} props auto = what the empty choice means
 */
export function AspectPicker({ label, options, value, auto, onChange }) {
  const name = useId();
  const chosen = options.find((option) => option.id === value);
  const tile = (id, shape) => html`<label key=${id ?? 'auto'} class="ratio">
    <input type="radio" name=${name} checked=${id === value} onChange=${() => onChange(id)} />
    <span class="ratio__face">
      ${id === value ? html`<${FocusFrame} />` : null}
      <span class="ratio__box"><i class=${id ? 'ratio__shape' : 'ratio__shape ratio__shape--auto'} style=${shape} /></span>
      <span class="ratio__name numbers">${id ?? 'Авто'}</span>
      <span class="ratio__word truncate">${id ? ASPECT_WORDS[id] : 'Любой'}</span>
    </span>
  </label>`;
  return html`<${Group} label=${label} hint=${chosen ? `${chosen.label.replace(/ \d+:\d+$/, '')}: ${chosen.hint}` : auto}>
    <div class="ratios" role="radiogroup" aria-label=${label}>
      ${auto ? tile(null, sizeOf('1:1')) : null} ${options.map((option) => tile(option.id, sizeOf(option.id)))}
    </div>
  <//>`;
}

function sizeOf(id) {
  const [width, height] = id.split(':').map(Number);
  const scale = SHAPE_SIDE / Math.max(width, height);
  return { width: `${Math.max(4, width * scale)}px`, height: `${Math.max(4, height * scale)}px` };
}

/** A few named values in a row; the hint of the chosen one is shown below. */
export function OptionPicker({ label, options, value, onChange, auto }) {
  const items = auto ? [{ id: null, label: 'Авто', hint: auto }, ...options] : options;
  return html`<${Group} label=${label} hint=${items.find((option) => option.id === value)?.hint}>
    <${Segmented} label=${label} options=${items.map(({ id, label: name }) => ({ id, label: name }))} value=${value} onChange=${onChange} />
  <//>`;
}

/* A row that shows the current choice and opens a window with all of them */

function PickRow({ label, value, picture, onOpen, onClear, clearLabel }) {
  return html`<div class="pick">
    <button type="button" class="pick__button" aria-haspopup="dialog" onClick=${onOpen}>
      <span class="pick__picture">${picture}</span>
      <span class="pick__text"><span class="pick__label">${label}</span><span class="pick__value truncate">${value}</span></span>
      ${onClear ? null : html`<${Icon} name="chevron-right" size=${20} />`}
    </button>
    ${onClear ? html`<${IconButton} icon="close" label=${clearLabel} onClick=${onClear} />` : null}
  </div>`;
}

/* Styles */

const fitsMedia = (style, media) => !media || style.kind === 'both' || style.kind === media;

export function StylePicker({ value, onChange, media }) {
  const [open, setOpen] = useState(false);
  useLoad(loadStyles);
  const style = useStore((s) => s.styles?.find((item) => item.id === value));
  return html`<${PickRow}
      label="Стиль"
      value=${style?.name ?? 'Без стиля'}
      picture=${style ? html`<${StyleCover} style=${style} />` : html`<${Icon} name="style" />`}
      onOpen=${() => setOpen(true)}
      onClear=${value && (() => onChange(null))}
      clearLabel="Убрать стиль"
    />
    ${open ? html`<${StyleDialog} value=${value} media=${media} onChange=${onChange} onClose=${() => setOpen(false)} />` : null}`;
}

export function StyleDialog({ value, media, onChange, onClose }) {
  const { error, reload } = useLoad(loadStyles);
  const styles = useStore((s) => s.styles);
  const ready = (styles ?? []).filter((style) => style.status !== 'learning' && style.status !== 'failed' && fitsMedia(style, media));
  const own = ready.filter((style) => !style.builtin);
  const builtin = ready.filter((style) => style.builtin);
  const pick = (id) => {
    onChange(id);
    onClose();
  };
  const tile = (style) => html`<button key=${style.id} type="button" class="look" aria-pressed=${style.id === value} onClick=${() => pick(style.id === value ? null : style.id)}>
    <span class="look__picture"><${StyleCover} style=${style} />${style.id === value ? html`<${FocusFrame} />` : null}</span>
    <span class="look__name">${style.name}</span>
  </button>`;
  return html`<${Dialog}
    title="Стиль"
    size="l"
    onClose=${onClose}
    footer=${html`<${Button} disabled=${!value} onClick=${() => pick(null)}>Без стиля<//>
      ${hasSmartBrain() ? html`<${Button} icon="plus" onClick=${() => (onClose(), setState({ modal: { kind: 'style', assetIds: [] } }))}>Обучить свой<//>` : null}`}
  >
    ${styles ? null : error ? html`<${ErrorNotice} error=${error} onRetry=${reload} />` : html`<${Loading} />`}
    ${own.length ? html`<h3 class="looks__title">Мои</h3><div class="looks">${own.map(tile)}</div>` : null}
    ${builtin.length ? html`${own.length ? html`<h3 class="looks__title">Готовые</h3>` : null}<div class="looks">${builtin.map(tile)}</div>` : null}
  <//>`;
}

/** The latest picture in this style, one of its examples, or just its colours. */
export function StyleCover({ style }) {
  const { asset } = useAsset(style.coverAssetId ?? style.assetIds?.[0]);
  if (asset) return html`<${Thumb} asset=${asset} />`;
  if (style.palette?.length) return html`<span class="palette" aria-hidden="true">${style.palette.map((color) => html`<i key=${color} style=${{ background: color }} />`)}</span>`;
  return html`<span class="thumb__blank"><${Icon} name="style" /></span>`;
}

/* Characters */

export function CharacterPicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  useLoad(loadCharacters);
  const characters = useStore((s) => s.characters);
  const chosen = (characters ?? []).filter((item) => value.includes(item.id));
  return html`<${PickRow}
      label="Герои"
      value=${chosen.length ? chosen.map((item) => item.name).join(', ') : 'Без героев'}
      picture=${chosen.length ? html`<${CharacterCover} character=${chosen[0]} />` : html`<${Icon} name="users" />`}
      onOpen=${() => setOpen(true)}
      onClear=${value.length ? () => onChange([]) : null}
      clearLabel="Убрать героев"
    />
    ${open ? html`<${CharacterDialog} value=${value} onChange=${onChange} onClose=${() => setOpen(false)} />` : null}`;
}

export function CharacterDialog({ value, onChange, onClose }) {
  const { error, reload } = useLoad(loadCharacters);
  const characters = useStore((s) => s.characters);
  const ready = (characters ?? []).filter((item) => item.status === 'ready');
  const toggle = (id) => onChange(value.includes(id) ? value.filter((item) => item !== id) : [...value, id]);
  const create = () => {
    onClose();
    setState({ modal: { kind: 'character', assetIds: [] } });
  };
  return html`<${Dialog}
    title="Герои"
    onClose=${onClose}
    footer=${html`<${Button} icon="plus" onClick=${create}>Добавить<//><${Button} kind="primary" onClick=${onClose}>Готово<//>`}
  >
    ${characters ? null : error ? html`<${ErrorNotice} error=${error} onRetry=${reload} />` : html`<${Loading} />`}
    ${characters && ready.length === 0
      ? html`<${Empty} small title="Героев пока нет">Герой это человек, питомец, вещь или логотип, который должен выглядеть одинаково на разных фото и видео.<//>`
      : null}
    ${ready.length
      ? html`<p class="small muted">Можно выбрать до ${CHARACTERS_MAX}.</p>
          <div class="heroes">
            ${ready.map((item) => {
              const chosen = value.includes(item.id);
              return html`<button key=${item.id} type="button" class="hero" aria-pressed=${chosen} disabled=${!chosen && value.length >= CHARACTERS_MAX} onClick=${() => toggle(item.id)}>
                <span class="hero__picture"><${CharacterCover} character=${item} />${chosen ? html`<${FocusFrame} />` : null}</span>
                <span class="hero__text"><span class="truncate">${item.name}</span><span class="small muted">${kindName(item.kind)}</span></span>
              </button>`;
            })}
          </div>`
      : null}
  <//>`;
}

const KIND_ICONS = { person: 'user', pet: 'pet', object: 'object', brand: 'brand' };
export const kindName = (kind) => CHARACTER_KINDS.find((item) => item.id === kind)?.label ?? '';
export const kindIcon = (kind) => KIND_ICONS[kind];

export function CharacterCover({ character }) {
  const { asset } = useAsset(character.assetIds[0]);
  return asset ? html`<${Thumb} asset=${asset} />` : html`<span class="thumb__blank"><${Icon} name=${kindIcon(character.kind)} /></span>`;
}

/** Names of the chosen style and characters, for the small labels at the message box. */
export function useNames({ styleId, characterIds }) {
  const style = useStore((s) => (styleId ? s.styles?.find((item) => item.id === styleId) : null));
  const characters = useStore((s) => s.characters);
  return { style, characters: (characters ?? []).filter((item) => characterIds.includes(item.id)) };
}
