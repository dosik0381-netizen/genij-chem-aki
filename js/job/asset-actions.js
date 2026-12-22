import { useState } from '../../vendor/preact-hooks.js';
import { UPSCALE_SIZES } from '../../shared/options.js';
import { estimateJobUsd } from '../../shared/pricing.js';
import * as api from '../api.js';
import { canShare, deleteAssets, fileName, patchAsset, rateAsset, saveFrame, shareAsset, toggleFavorite } from '../actions.js';
import { isLocal, useFree, useSmartBrain } from '../engine.js';
import { cx, html } from '../html.js';
import { fits8K } from '../limits.js';
import { setState } from '../store.js';
import { aboutUsd } from '../text.js';
import { Button, IconButton } from '../ui/basics.js';
import { Dialog } from '../ui/dialog.js';
import { Icon } from '../ui/icons.js';
import { Menu } from '../ui/menu.js';
import { AssetInfo } from './asset-info.js';
import { animateAsset, continueInChat, cutOutAsset, editAsset, editWords, enlargeAsset, extendVideo, makeVariant, reuseSettings, useAsExample } from './places.js';

/**
 * Everything a person can do with one result.
 * @param {{asset:object, place:object, job?:object, playerRef?:object, onDeleted?:() => void}} props
 *   job = the job that made the file, when it is known
 */
export function AssetActions({ asset, place, job, playerRef, onDeleted }) {
  const [open, setOpen] = useState(null); // 'info' | 'enlarge'
  const [busy, setBusy] = useState(false);
  const isVideo = asset.kind === 'video';
  const made = asset.origin === 'generated';
  const free = useFree();
  const smart = useSmartBrain();
  // The free service only draws from words; moving photos has nothing to vary.
  const canVary = made && !(free && isVideo);

  const variant = async () => {
    setBusy(true);
    await makeVariant(asset, place);
    setBusy(false);
  };
  const remove = async () => (await deleteAssets([asset])) && onDeleted?.();
  const learnStyle = () => setState({ viewer: null, modal: { kind: 'style', assetIds: [asset.id] } });
  const learnCharacter = () => setState({ viewer: null, modal: { kind: 'character', assetIds: [asset.id] } });

  const menu = [
    free && canVary && { label: 'Ещё вариант', hint: 'по тому же описанию', icon: 'variant', onSelect: variant },
    free && canVary && asset.prompt && { label: 'Изменить описание', hint: 'и сделать новое фото', icon: 'edit', onSelect: () => editWords(asset, place, job) },
    !free && !isVideo && { label: 'Увеличить', hint: '2K, 4K или 8K', icon: 'enlarge', onSelect: () => setOpen('enlarge') },
    !free && !isVideo && { label: 'Убрать фон', icon: 'cutout', onSelect: () => cutOutAsset(asset, place) },
    isVideo && playerRef && { label: 'Сохранить кадр', hint: 'тот, что сейчас на экране', icon: 'frame', onSelect: () => saveFrame(playerRef.current, asset) },
    !free && !isVideo && { label: 'Взять как пример', icon: 'example', onSelect: () => useAsExample(asset, place) },
    place.kind !== 'chat' && { label: 'Обсудить в чате', icon: 'chat', onSelect: () => continueInChat(null, [asset]) },
    smart && !isVideo && { label: 'Сделать из фото стиль', icon: 'style', onSelect: learnStyle },
    !free && !isVideo && { label: 'Добавить в герои', icon: 'user', onSelect: learnCharacter },
    { label: asset.favorite ? 'Убрать из избранного' : 'В избранное', icon: asset.favorite ? 'heart-on' : 'heart', onSelect: () => toggleFavorite(asset) },
    canShare() && !isLocal() && { label: 'Поделиться', icon: 'share', onSelect: () => shareAsset(asset) },
    job && (place.kind !== 'chat' || job.story) && { label: 'Взять настройки в форму', icon: 'sliders', onSelect: () => reuseSettings(job) },
    { label: 'Подробности', hint: 'описание, размер, дата', icon: 'info', onSelect: () => setOpen('info') },
    { label: 'Удалить', icon: 'trash', danger: true, onSelect: remove },
  ];

  return html`<div class="actions">
    <div class="actions__row">
      <${Button} kind="quiet" size="s" icon="download" href=${api.downloadUrl(asset)} download=${fileName(asset)}>Скачать<//>
      ${free || (isVideo && !asset.canEditVideo) ? null : html`<${Button} kind="quiet" size="s" icon="edit" onClick=${() => editAsset(asset, place)}>Изменить<//>`}
      ${isVideo ? null : html`<${Button} kind="quiet" size="s" icon="animate" onClick=${() => animateAsset(asset, place)}>Оживить<//>`}
      ${!free && isVideo && asset.canExtendVideo ? html`<${Button} kind="quiet" size="s" icon="extend" onClick=${() => extendVideo(asset, place)}>Продлить<//>` : null}
      ${canVary && !free ? html`<${Button} kind="quiet" size="s" icon="variant" busy=${busy} onClick=${variant}>Ещё вариант<//>` : null}
      ${isLocal() && canShare() ? html`<${Button} kind="quiet" size="s" icon="share" onClick=${() => shareAsset(asset)}>Поделиться<//>` : null}
      <span class="actions__marks">
        ${made && !isLocal() ? html`<${RatingButtons} asset=${asset} />` : null}
        <${Menu}
          title="Что сделать"
          items=${menu}
          trigger=${(props) => html`<${IconButton} icon="more" label="Другие действия" ...${props} />`}
        />
      </span>
    </div>
    ${made && asset.rating === -1 ? html`<${WhatIsWrong} key=${asset.id} asset=${asset} />` : null}
    ${open === 'info' ? html`<${AssetInfo} asset=${asset} onClose=${() => setOpen(null)} />` : null}
    ${open === 'enlarge' ? html`<${EnlargeDialog} asset=${asset} place=${place} onClose=${() => setOpen(null)} />` : null}
  </div>`;
}

function RatingButtons({ asset }) {
  const button = (rating, icon, label) => html`<${IconButton}
    icon=${asset.rating === rating ? `${icon}-on` : icon}
    label=${label}
    active=${asset.rating === rating}
    aria-pressed=${asset.rating === rating}
    onClick=${() => rateAsset(asset, rating)}
  />`;
  return html`${button(1, 'like', 'Нравится')}${button(-1, 'dislike', 'Не нравится')}`;
}

const REASONS = ['Лицо или руки', 'Не тот стиль', 'Не то, что просили', 'Цвета', 'Композиция'];

/** The assistant learns from the reason, so it is worth one more tap. */
function WhatIsWrong({ asset }) {
  const [text, setText] = useState(asset.ratingNote);
  const saved = asset.ratingNote !== '' && asset.ratingNote === text.trim();
  const save = (value) => {
    setText(value);
    if (value.trim() !== asset.ratingNote) patchAsset(asset, { ratingNote: value.trim() });
  };
  const submit = (event) => {
    event.preventDefault();
    save(text);
  };
  return html`<form class="wrong" onSubmit=${submit}>
    <label class="wrong__label" for=${`wrong-${asset.id}`}>Что не так? Ассистент учтёт это в следующий раз.</label>
    <div class="wrong__chips">
      ${REASONS.map((reason) => html`<button key=${reason} type="button" class=${cx('chip', text === reason && 'is-active')} aria-pressed=${text === reason} onClick=${() => save(reason)}>${reason}</button>`)}
    </div>
    <div class="wrong__line">
      <input class="input" id=${`wrong-${asset.id}`} value=${text} maxlength="500" placeholder="Своими словами" onInput=${(event) => setText(event.currentTarget.value)} />
      <${Button} type="submit" disabled=${!text.trim() || saved}>${saved ? 'Записали' : 'Готово'}<//>
    </div>
  </form>`;
}

const ENLARGE_HINTS = { '2K': 'чётко на экране', '4K': 'для печати', '8K': 'для большой печати, дольше' };

function EnlargeDialog({ asset, place, onClose }) {
  return html`<${Dialog} size="s" title="Увеличить фото" onClose=${onClose}>
    <p class="muted">Деталей и чёткости станет больше, содержание не изменится.</p>
    <div class="options">
      ${UPSCALE_SIZES.map((size) => {
        const blocked = size === '8K' && !fits8K(asset);
        const price = estimateJobUsd({ type: 'upscale', params: { size }, inputCount: 1 });
        return html`<button key=${size} type="button" class="option" disabled=${blocked} onClick=${() => (onClose(), enlargeAsset(asset, place, size))}>
          <span class="option__title">До ${size}</span>
          <span class="option__text">${blocked ? 'сначала увеличьте до 2K' : ENLARGE_HINTS[size]}</span>
          <span class="option__price numbers">${aboutUsd(price)}</span>
        </button>`;
      })}
    </div>
  <//>`;
}
