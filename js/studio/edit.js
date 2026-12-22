import { useState } from '../../vendor/preact-hooks.js';
import { IMAGE_ASPECTS, IMAGE_SIZES, LIMITS, UPSCALE_SIZES, VIDEO_DURATION_SHORT, VIDEO_RESOLUTIONS } from '../../shared/options.js';
import * as api from '../api.js';
import { attempt } from '../actions.js';
import { useAsset } from '../data.js';
import { html } from '../html.js';
import { fits8K, maskProblem, maskSize } from '../limits.js';
import { MaskEditor } from '../mask-editor.js';
import { preparePhoto } from '../media.js';
import { makePreview } from '../previews.js';
import { putAssets } from '../store.js';
import { getStudioForm, patchStudioForm, useStudioForm } from '../studio-form.js';
import { dimensions, seconds } from '../text.js';
import { Button, Empty, Group, Loading, Notice, Segmented, Slider, TextField } from '../ui/basics.js';
import { FilesField } from '../ui/files.js';
import { AspectPicker, CharacterPicker, OptionPicker, StylePicker } from '../ui/pickers.js';
import { ratioOf } from '../ui/picture.js';
import { PromptField, RunBar, reference, useExtraPhotos } from './parts.js';
import { COUNTS } from './photo.js';

const PHOTO_ACTIONS = [
  { id: 'words', label: 'Словами', icon: 'edit' },
  { id: 'mask', label: 'Место', icon: 'brush' },
  { id: 'upscale', label: 'Увеличить', icon: 'enlarge' },
  { id: 'cutout', label: 'Без фона', icon: 'cutout' },
];
const VIDEO_ACTIONS = [
  { id: 'words', label: 'Изменить словами', icon: 'edit' },
  { id: 'extend', label: 'Продлить', icon: 'extend' },
];
const CUTOUT_SIZES = ['1K', '2K', '4K'].map((id) => ({ id, label: id }));

export function EditForm({ onStarted }) {
  const [form, patch] = useStudioForm('edit');
  const { asset, gone } = useAsset(form.sourceId);
  const setSource = (update) => {
    const now = getStudioForm('edit').sourceId;
    const next = update(now ? [now] : []).at(-1) ?? null;
    if (next !== now) patchStudioForm('edit', { sourceId: next, maskId: null });
  };
  const source = html`<${FilesField}
    label="Что изменить"
    ids=${form.sourceId && !gone ? [form.sourceId] : []}
    max=${1}
    kinds=${['image', 'video']}
    allow=${videoReason}
    uploadsKey="studio:source"
    change=${setSource}
    addLabel="Выбрать"
  />`;
  if (!asset) {
    return html`<form class="form">${source}
      ${form.sourceId && !gone ? html`<${Loading} label="Открываю файл" />` : html`<${Empty} small title="Выберите фото или видео">Можно поправить словами, закрасить место для замены, увеличить, убрать фон или продлить видео.<//>`}
    </form>`;
  }
  return html`<form class="form" onSubmit=${(event) => event.preventDefault()}>
    ${source}
    ${asset.kind === 'video' ? html`<${VideoEdit} ...${{ asset, form, patch, onStarted }} />` : html`<${PhotoEdit} ...${{ asset, form, patch, onStarted }} />`}
  </form>`;
}

/** Google changes only the videos that were made here, and only for some time. */
const videoReason = (asset) => (asset.kind === 'video' && !asset.canEditVideo && !asset.canExtendVideo ? 'нельзя изменить' : null);

/* Photo */

function PhotoEdit({ asset, form, patch, onStarted }) {
  const action = PHOTO_ACTIONS.some((item) => item.id === form.action) ? form.action : 'words';
  const Body = { words: PhotoWords, mask: PhotoMask, upscale: Upscale, cutout: Cutout }[action];
  return html`<${Segmented} stacked label="Что сделать с фото" options=${PHOTO_ACTIONS} value=${action} onChange=${(value) => patch({ action: value })} />
    <${Body} ...${{ asset, form, patch, onStarted }} />`;
}

const sourceOf = (asset) => ({ assetId: asset.id, role: 'source' });

function RefsField({ form, max }) {
  return html`<${FilesField}
    label="Примеры, если нужны"
    hint="Например, вещь, которую надо добавить"
    ids=${form.refs}
    max=${max}
    uploadsKey="studio:edit"
    change=${(update) => patchStudioForm('edit', { refs: update(getStudioForm('edit').refs) })}
  />`;
}

function PhotoWords({ asset, form, patch, onStarted }) {
  const extra = useExtraPhotos(form);
  const { aspectRatio, size, count, styleId, characterIds, enhance } = form;
  const refs = form.refs.slice(0, LIMITS.imageRefsMax - 1);
  const request = {
    type: 'image_edit',
    prompt: form.prompt.trim(),
    params: { aspectRatio, size, count },
    inputs: [sourceOf(asset), ...refs.map(reference)],
    styleId,
    characterIds,
    enhance,
  };
  return html`
    <${PromptField} kind="image" form=${form} patch=${patch} label="Что изменить" placeholder="Замени небо на закатное, остальное оставь как есть" />
    <${RefsField} form=${form} max=${LIMITS.imageRefsMax - 1} />
    <${AspectPicker} label="Формат" options=${IMAGE_ASPECTS} value=${aspectRatio} auto="Как у исходного фото" onChange=${(value) => patch({ aspectRatio: value })} />
    <${OptionPicker} label="Качество" options=${IMAGE_SIZES} value=${size} onChange=${(value) => patch({ size: value })} />
    <${Group} label="Сколько вариантов"><${Segmented} label="Сколько вариантов" options=${COUNTS} value=${count} onChange=${(value) => patch({ count: value })} /><//>
    <div class="picks-column">
      <${StylePicker} value=${styleId} media="image" onChange=${(value) => patch({ styleId: value })} />
      <${CharacterPicker} value=${characterIds} onChange=${(value) => patch({ characterIds: value })} />
    </div>
    <${RunBar} label="Изменить фото" request=${request} inputCount=${1 + refs.length + extra} problem=${request.prompt ? null : 'Напишите, что изменить.'} onStarted=${onStarted} />
  `;
}

function PhotoMask({ asset, form, patch, onStarted }) {
  const [editing, setEditing] = useState(false);
  const { asset: mask } = useAsset(form.maskId);
  const problem = asset.width ? maskProblem(asset) : 'ok';
  const refs = form.refs.slice(0, LIMITS.imageRefsMax - 2);
  const request = {
    type: 'image_edit',
    prompt: form.prompt.trim(),
    params: { size: form.size, count: form.count },
    inputs: [sourceOf(asset), ...(form.maskId ? [{ assetId: form.maskId, role: 'mask' }] : []), ...refs.map(reference)],
    enhance: form.enhance,
  };
  const missing = !form.maskId ? 'Закрасьте место, которое нужно изменить.' : request.prompt ? null : 'Напишите, что должно появиться на этом месте.';
  if (problem === 'large') return html`<${SmallerCopy} asset=${asset} />`;
  return html`
    <div class="area" style=${{ '--ratio': ratioOf(asset) }}>
      <button type="button" class="area__picture" aria-label="Закрасить место" onClick=${() => setEditing(true)}>
        <img src=${asset.thumbUrl ?? asset.url} alt="" draggable=${false} />
        ${mask ? html`<i class="area__mask" style=${{ maskImage: `url("${mask.url}")` }} />` : null}
      </button>
      <${Button} icon="brush" onClick=${() => setEditing(true)}>${mask ? 'Изменить выделение' : 'Закрасить место'}<//>
    </div>
    ${problem === 'ok' ? null : html`<${Notice}>${problem === 'small' ? 'Фото маленькое, поэтому граница выделения получится примерной. Точнее будет, если сначала увеличить фото до 2K.' : 'Фото очень вытянутое, поэтому граница выделения получится примерной.'}<//>`}
    <${PromptField} kind="image" form=${form} patch=${patch} label="Что должно быть на этом месте" placeholder="Букет белых пионов в стеклянной вазе" />
    <${RefsField} form=${form} max=${LIMITS.imageRefsMax - 2} />
    <${OptionPicker} label="Качество" options=${IMAGE_SIZES} value=${form.size} onChange=${(value) => patch({ size: value })} />
    <${Group} label="Сколько вариантов"><${Segmented} label="Сколько вариантов" options=${COUNTS} value=${form.count} onChange=${(value) => patch({ count: value })} /><//>
    <${RunBar} label="Заменить место" request=${request} inputCount=${2 + refs.length} problem=${missing} onStarted=${onStarted} />
    ${editing ? html`<${MaskEditor} asset=${asset} onClose=${() => setEditing(false)} onDone=${(maskId) => patch({ maskId })} />` : null}
  `;
}

/** The model repaints an area precisely only in pictures up to the 2K size. */
function SmallerCopy({ asset }) {
  const [busy, setBusy] = useState(false);
  const size = maskSize(asset);
  const copy = async () => {
    setBusy(true);
    await attempt(async () => {
      const { blob, ...facts } = await preparePhoto(await api.fetchFile(asset), Math.max(size.width, size.height));
      const { asset: smaller } = await api.uploadAsset(blob, { name: `${asset.title || 'Фото'}, копия`, ...facts });
      putAssets([smaller]);
      makePreview(smaller, blob);
      patchStudioForm('edit', { sourceId: smaller.id, maskId: null });
    });
    setBusy(false);
  };
  return html`<${Notice} title="Фото слишком большое для точного выделения" action=${html`<${Button} size="s" kind="primary" busy=${busy} onClick=${copy}>Сделать копию и продолжить<//>`}>
    Сейчас ${dimensions(asset.width, asset.height)}. Нужна копия ${dimensions(size.width, size.height)}, исходное фото останется как есть. Готовую работу можно будет увеличить.
  <//>`;
}

function Upscale({ asset, form, patch, onStarted }) {
  const large = fits8K(asset);
  const size = form.upscaleSize === '8K' && !large ? '4K' : form.upscaleSize;
  const options = UPSCALE_SIZES.filter((id) => id !== '8K' || large).map((id) => ({ id, label: id }));
  return html`
    <${Group} label="До какого размера" hint=${large ? 'Деталей и чёткости станет больше, содержание не изменится' : 'Чтобы получить 8K, сначала увеличьте фото до 2K'}>
      <${Segmented} label="До какого размера" options=${options} value=${size} onChange=${(value) => patch({ upscaleSize: value })} />
    <//>
    <${RunBar} label="Увеличить" request=${{ type: 'upscale', prompt: '', params: { size }, inputs: [sourceOf(asset)] }} inputCount=${1} onStarted=${onStarted} />
  `;
}

function Cutout({ asset, form, patch, onStarted }) {
  return html`
    <${TextField}
      label="Что оставить"
      hint="Можно не заполнять: останется главный предмет или человек"
      placeholder="Девочка и собака"
      maxlength="300"
      value=${form.subject}
      onInput=${(subject) => patch({ subject })}
    />
    <${Group} label="Качество" hint="Получится PNG с прозрачным фоном">
      <${Segmented} label="Качество" options=${CUTOUT_SIZES} value=${form.cutoutSize} onChange=${(value) => patch({ cutoutSize: value })} />
    <//>
    <${RunBar} label="Убрать фон" request=${{ type: 'cutout', prompt: form.subject.trim(), params: { size: form.cutoutSize }, inputs: [sourceOf(asset)] }} inputCount=${1} onStarted=${onStarted} />
  `;
}

/* Video */

function VideoEdit({ asset, form, patch, onStarted }) {
  const options = VIDEO_ACTIONS.filter((item) => (item.id === 'extend' ? asset.canExtendVideo : asset.canEditVideo));
  const action = options.some((item) => item.id === form.action) ? form.action : options[0]?.id;
  if (!action) {
    return html`<${Notice} tone="warning" title="Это видео нельзя изменить">Google меняет только видео, которые сделаны здесь, не длиннее 15 секунд, и хранит исходник ограниченное время.<//>`;
  }
  const refs = form.refs.slice(0, LIMITS.videoRefsMax);
  const extend = action === 'extend';
  const request = {
    type: extend ? 'video_extend' : 'video_edit',
    prompt: form.prompt.trim(),
    params: { resolution: form.resolution, ...(extend ? { durationS: form.durationS } : {}) },
    inputs: [sourceOf(asset), ...refs.map(reference)],
    enhance: form.enhance,
  };
  return html`
    ${options.length > 1 ? html`<${Segmented} label="Что сделать с видео" options=${options} value=${action} onChange=${(value) => patch({ action: value })} />` : null}
    <${PromptField}
      kind="video"
      form=${form}
      patch=${patch}
      optional=${extend}
      label=${extend ? 'Что будет дальше' : 'Что изменить'}
      placeholder=${extend ? 'Камера поднимается выше, открывается вид на город' : 'Сделай вечер вместо дня, включи огни в окнах'}
    />
    ${extend
      ? html`<${Slider}
          label="На сколько продлить"
          value=${form.durationS}
          min=${VIDEO_DURATION_SHORT.min}
          max=${VIDEO_DURATION_SHORT.max}
          format=${seconds}
          onInput=${(durationS) => patch({ durationS })}
        />`
      : null}
    <${OptionPicker} label="Качество" options=${VIDEO_RESOLUTIONS} value=${form.resolution} onChange=${(value) => patch({ resolution: value })} />
    <${RefsField} form=${form} max=${LIMITS.videoRefsMax} />
    <${RunBar}
      label=${extend ? 'Продлить видео' : 'Изменить видео'}
      request=${request}
      durationS=${extend ? undefined : asset.duration}
      inputCount=${refs.length}
      problem=${extend || request.prompt ? null : 'Напишите, что изменить.'}
      onStarted=${onStarted}
    />
  `;
}
