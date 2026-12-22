import { DEFAULTS, FREE, IMAGE_ASPECTS, IMAGE_SIZES, VIDEO_ASPECTS, VIDEO_RESOLUTIONS } from '../../shared/options.js';
import { estimateJobUsd } from '../../shared/pricing.js';
import { patchDraft } from '../drafts.js';
import { FREE_ASPECTS, FREE_RESOLUTIONS, isFree, useFree } from '../engine.js';
import { html } from '../html.js';
import { useStore } from '../store.js';
import { aboutUsd, count, seconds } from '../text.js';
import { Button, Group, Segmented } from '../ui/basics.js';
import { Dialog } from '../ui/dialog.js';
import { AspectPicker, CharacterPicker, OptionPicker, StylePicker } from '../ui/pickers.js';

const COUNTS = [null, 1, 2, 3, 4].map((id) => ({ id, label: id === null ? 'Авто' : String(id) }));
const LENGTHS = [null, 5, 8, 10, 15].map((id) => ({ id, label: id === null ? 'Авто' : `${id}\u00A0с` }));

/** Which of the chosen values matter now: the assistant gets only these. */
export function activeParams({ mode, params }) {
  const wanted = (key) => mode === 'auto' || key.startsWith(mode);
  return Object.fromEntries(Object.entries(params).filter(([key, value]) => value !== null && value !== undefined && wanted(key) && (!isFree() || isFreeValue(key, value))));
}

/** Choices remembered from the paid mode must not go into a free request. */
function isFreeValue(key, value) {
  if (key === 'imageSize') return false;
  if (key === 'imageAspect') return FREE.imageAspects.includes(value);
  return key !== 'videoResolution' || FREE.videoResolutions.includes(value);
}

/** Chosen values as small labels: [{key, label, patch}], where `patch` takes the value away. */
export function chosenValues(draft, { style, characters }) {
  const names = {
    imageAspect: (value) => `Фото ${value}`,
    imageSize: (value) => value,
    imageCount: (value) => count(value, 'вариант', 'варианта', 'вариантов'),
    videoAspect: (value) => `Видео ${value}`,
    videoResolution: (value) => (value === '4k' ? '4K' : value),
    videoDurationS: seconds,
  };
  const list = Object.entries(activeParams(draft)).map(([key, value]) => ({
    key,
    label: names[key](value),
    patch: { params: { ...draft.params, [key]: null } },
  }));
  if (style) list.push({ key: 'style', label: style.name, icon: 'style', patch: { styleId: null } });
  for (const item of characters) {
    list.push({ key: item.id, label: item.name, icon: 'user', patch: { characterIds: draft.characterIds.filter((id) => id !== item.id) } });
  }
  return list;
}

/** Format, quality and the rest for people who want to choose themselves. */
export function SettingsSheet({ chatId, draft, onClose }) {
  const { mode, params } = draft;
  const free = useFree();
  const set = (patch) => patchDraft(chatId, { params: { ...params, ...patch } });
  const media = { image: 'image', video: 'video' }[mode];
  const isEmpty = chosenCount(draft) === 0;
  return html`<${Dialog}
    title="Настройки"
    onClose=${onClose}
    footer=${html`<${Button} disabled=${isEmpty} onClick=${() => patchDraft(chatId, { params: {}, styleId: null, characterIds: [] })}>Сбросить<//>
      <${Button} kind="primary" onClick=${onClose}>Готово<//>`}
  >
    <p class="muted">Всё, что вы не выбрали, ассистент подберёт сам.</p>
    ${mode === 'video'
      ? null
      : html`<section class="form-part">
          ${mode === 'auto' ? html`<h3 class="form-part__title">Фото</h3>` : null}
          <${AspectPicker} label="Формат" options=${free ? FREE_ASPECTS : IMAGE_ASPECTS} value=${params.imageAspect ?? null} auto="Ассистент выберет сам" onChange=${(imageAspect) => set({ imageAspect })} />
          ${free ? null : html`<${OptionPicker} label="Качество" options=${IMAGE_SIZES} value=${params.imageSize ?? null} auto="Обычно 1K, этого хватает для экрана" onChange=${(imageSize) => set({ imageSize })} />`}
          <${Group} label="Сколько вариантов">
            <${Segmented} label="Сколько вариантов" options=${COUNTS} value=${params.imageCount ?? null} onChange=${(imageCount) => set({ imageCount })} />
          <//>
        </section>`}
    ${mode === 'image'
      ? null
      : html`<section class="form-part">
          ${mode === 'auto' ? html`<h3 class="form-part__title">${free ? 'Движение из фото' : 'Видео'}</h3>` : null}
          <${AspectPicker} label="Формат" options=${VIDEO_ASPECTS} value=${params.videoAspect ?? null} auto="Ассистент выберет сам" onChange=${(videoAspect) => set({ videoAspect })} />
          <${OptionPicker} label="Качество" options=${free ? FREE_RESOLUTIONS : VIDEO_RESOLUTIONS} value=${params.videoResolution ?? null} auto="Обычно 720p" onChange=${(videoResolution) => set({ videoResolution })} />
          <${Group} label="Длина">
            <${Segmented} label="Длина" options=${LENGTHS} value=${params.videoDurationS ?? null} onChange=${(videoDurationS) => set({ videoDurationS })} />
          <//>
        </section>`}
    <section class="form-part">
      <${StylePicker} value=${draft.styleId} media=${media} onChange=${(styleId) => patchDraft(chatId, { styleId })} />
      ${free ? null : html`<${CharacterPicker} value=${draft.characterIds} onChange=${(characterIds) => patchDraft(chatId, { characterIds })} />`}
    </section>
    ${free ? null : html`<${Prices} mode=${mode} params=${params} />`}
  <//>`;
}

const chosenCount = ({ params, styleId, characterIds }) =>
  Object.values(params).filter((value) => value !== null && value !== undefined).length + (styleId ? 1 : 0) + characterIds.length;

function Prices({ mode, params }) {
  const prefs = useStore((s) => s.user?.prefs);
  const photo = estimateJobUsd({
    type: 'image',
    params: { size: params.imageSize ?? prefs?.image?.size ?? DEFAULTS.image.size, count: params.imageCount ?? prefs?.image?.count ?? 1 },
  });
  const video = estimateJobUsd({
    type: 'video',
    params: {
      resolution: params.videoResolution ?? prefs?.video?.resolution ?? DEFAULTS.video.resolution,
      durationS: params.videoDurationS ?? prefs?.video?.durationS ?? DEFAULTS.video.durationS,
    },
  });
  const parts = [mode !== 'video' && `фото ${aboutUsd(photo)}`, mode !== 'image' && `видео ${aboutUsd(video)}`].filter(Boolean);
  return html`<p class="small muted numbers">С такими настройками: ${parts.join(', ')}.</p>`;
}
