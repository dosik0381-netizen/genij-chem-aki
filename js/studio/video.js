import { FREE, LIMITS, VIDEO_ASPECTS, VIDEO_DURATION, VIDEO_DURATION_SHORT, VIDEO_RESOLUTIONS } from '../../shared/options.js';
import { FREE_RESOLUTIONS, oneOf, useFree } from '../engine.js';
import { html } from '../html.js';
import { getStudioForm, patchStudioForm, useStudioForm } from '../studio-form.js';
import { seconds } from '../text.js';
import { Group, Segmented, Slider } from '../ui/basics.js';
import { FilesField } from '../ui/files.js';
import { AspectPicker, CharacterPicker, OptionPicker, StylePicker } from '../ui/pickers.js';
import { PromptField, RunBar, reference, useExtraPhotos } from './parts.js';

const WAYS = [
  { id: 'text', label: 'По описанию' },
  { id: 'photo', label: 'Оживить фото' },
  { id: 'examples', label: 'По примерам' },
];
const PLACEHOLDERS = {
  text: 'Волны накатывают на песок, камера медленно летит над берегом, закат, шум моря',
  photo: 'Она поворачивает голову и улыбается, волосы колышутся от ветра',
  examples: 'Кружка с первого фото стоит на столе, к ней тянется рука, утренний свет',
};
const SOUND_HINT = 'Звук появится сам. Если кто-то говорит, напишите слова в кавычках: бариста говорит «Доброе утро».';

export function VideoForm(props) {
  return useFree() ? html`<${FreeVideo} ...${props} />` : html`<${PaidVideo} ...${props} />`;
}

const FREE_WAYS = [
  { id: 'photos', label: 'Из моих фото' },
  { id: 'text', label: 'По описанию' },
];

/** A clip from photos with a moving camera. It says plainly that no new video is drawn. */
function FreeVideo({ onStarted }) {
  const [form, patch] = useStudioForm('video');
  const byWords = form.freeWay === 'text';
  const photoIds = byWords ? [] : form.photoIds.slice(0, FREE.videoPhotosMax);
  const { min, max } = FREE.videoDuration;
  const durationS = Math.min(max, Math.max(min, form.durationS));
  const resolution = oneOf(FREE_RESOLUTIONS, form.resolution, '720p');
  const { aspectRatio, motion } = form;
  const request = {
    type: 'video',
    prompt: byWords ? form.prompt.trim() : 'Движение из фото',
    params: { aspectRatio, resolution, durationS, motion },
    inputs: photoIds.map(reference),
    styleId: byWords ? form.styleId : null,
    characterIds: [],
    enhance: byWords && form.enhance,
  };
  const missing = byWords ? !request.prompt && 'Опишите, что должно быть на фото.' : photoIds.length === 0 && 'Добавьте хотя бы одно фото.';
  return html`<form class="form" onSubmit=${(event) => event.preventDefault()}>
    <div class="about">
      <h2 class="about__title">Движение из фото</h2>
      <p class="muted">Камера плавно двигается по фото, несколько фото сменяют друг друга. Люди и вещи на них не шевелятся, звука нет.</p>
    </div>
    <${Segmented} label="Из чего сделать ролик" options=${FREE_WAYS} value=${byWords ? 'text' : 'photos'} onChange=${(freeWay) => patch({ freeWay })} />
    ${byWords
      ? html`<${PromptField} kind="image" label="Что должно быть на фото" hint="Сначала появится фото, потом из него получится ролик" form=${form} patch=${patch} placeholder="Горное озеро на рассвете, туман над водой, сосны на берегу" />`
      : html`<${FilesField}
          label="Фото"
          hint="Ролик покажет их в том же порядке"
          ids=${photoIds}
          max=${FREE.videoPhotosMax}
          uploadsKey="studio:motion"
          change=${(update) => patchStudioForm('video', { photoIds: update(getStudioForm('video').photoIds) })}
          addLabel="Добавить"
        />`}
    <${Group} label="Как двигается камера">
      <${Segmented} compact wrap label="Как двигается камера" options=${FREE.motions} value=${motion} onChange=${(value) => patch({ motion: value })} />
    <//>
    <${Slider} label="Длина" value=${durationS} min=${min} max=${max} format=${seconds} onInput=${(value) => patch({ durationS: value })} />
    <${AspectPicker} label="Формат" options=${VIDEO_ASPECTS} value=${aspectRatio} onChange=${(value) => patch({ aspectRatio: value })} />
    <${OptionPicker} label="Качество" options=${FREE_RESOLUTIONS} value=${resolution} onChange=${(value) => patch({ resolution: value })} />
    ${byWords ? html`<${StylePicker} value=${form.styleId} media="image" onChange=${(value) => patch({ styleId: value })} />` : null}
    <${RunBar}
      label="Создать ролик"
      note=${byWords ? 'Бесплатно. Описание уйдёт на pollinations.ai, для перевода может уйти в MyMemory' : 'Бесплатно. Фото никуда не отправляются'}
      request=${request}
      inputCount=${0}
      problem=${missing || null}
      onStarted=${onStarted}
    />
  </form>`;
}

function PaidVideo({ onStarted }) {
  const [form, patch] = useStudioForm('video');
  const { way, aspectRatio, resolution } = form;
  const twoFrames = way === 'photo' && Boolean(form.firstId && form.lastId);
  const range = twoFrames ? VIDEO_DURATION_SHORT : VIDEO_DURATION;
  const durationS = Math.min(form.durationS, range.max);
  // The first frame already shows who and where; the model takes either a frame or examples, not both.
  const characterIds = way === 'photo' ? [] : form.characterIds;
  const styleId = form.styleId;
  const extra = useExtraPhotos({ styleId: way === 'photo' ? null : styleId, characterIds });

  const frames = [form.firstId && { assetId: form.firstId, role: 'first_frame' }, form.lastId && { assetId: form.lastId, role: 'last_frame' }].filter(Boolean);
  const inputs = { text: [], photo: frames, examples: form.refs.map(reference) }[way];
  const request = { type: 'video', prompt: form.prompt.trim(), params: { aspectRatio, resolution, durationS }, inputs, styleId, characterIds, enhance: form.enhance };

  const missing =
    way === 'photo' && !form.firstId
      ? 'Добавьте фото, с которого начнётся видео.'
      : way === 'examples' && form.refs.length === 0
        ? 'Добавьте хотя бы одно фото-пример.'
        : null;
  const frame = (key) => (update) => {
    const now = getStudioForm('video')[key];
    patchStudioForm('video', { [key]: update(now ? [now] : []).at(-1) ?? null });
  };

  return html`<form class="form" onSubmit=${(event) => event.preventDefault()}>
    <${Segmented} label="Как сделать видео" options=${WAYS} value=${way} onChange=${(value) => patch({ way: value })} />
    ${way === 'photo'
      ? html`<div class="frames">
          <${FilesField} label="Первый кадр" ids=${form.firstId ? [form.firstId] : []} max=${1} uploadsKey="studio:first" change=${frame('firstId')} addLabel="Фото" />
          <${FilesField} label="Последний, если нужен" ids=${form.lastId ? [form.lastId] : []} max=${1} uploadsKey="studio:last" change=${frame('lastId')} addLabel="Фото" />
        </div>`
      : null}
    ${way === 'examples'
      ? html`<${FilesField}
          label="Примеры"
          hint="Люди, вещи и места, которые должны быть в видео"
          ids=${form.refs}
          max=${LIMITS.videoRefsMax}
          uploadsKey="studio:video"
          change=${(update) => patchStudioForm('video', { refs: update(getStudioForm('video').refs) })}
        />`
      : null}
    <${PromptField} kind="video" form=${form} patch=${patch} placeholder=${PLACEHOLDERS[way]} hint=${SOUND_HINT} />
    <${AspectPicker} label="Формат" options=${VIDEO_ASPECTS} value=${aspectRatio} onChange=${(value) => patch({ aspectRatio: value })} />
    <${OptionPicker} label="Качество" options=${VIDEO_RESOLUTIONS} value=${resolution} onChange=${(value) => patch({ resolution: value })} />
    <${Slider}
      label="Длина"
      value=${durationS}
      min=${range.min}
      max=${range.max}
      format=${seconds}
      onInput=${(value) => patch({ durationS: value })}
    />
    <div class="picks-column">
      <${StylePicker} value=${styleId} media="video" onChange=${(value) => patch({ styleId: value })} />
      ${way === 'photo' ? null : html`<${CharacterPicker} value=${form.characterIds} onChange=${(value) => patch({ characterIds: value })} />`}
    </div>
    <${RunBar}
      label="Создать видео"
      request=${request}
      inputCount=${inputs.length + extra}
      problem=${missing ?? (request.prompt ? null : 'Опишите, что происходит в видео.')}
      onStarted=${onStarted}
    />
  </form>`;
}
