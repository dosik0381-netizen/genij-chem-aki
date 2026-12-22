import { FREE, IMAGE_ASPECTS, IMAGE_SIZES, LIMITS, THINKING_LEVELS } from '../../shared/options.js';
import { FREE_ASPECTS, oneOf, useFree } from '../engine.js';
import { html } from '../html.js';
import { photos } from '../text.js';
import { getStudioForm, patchStudioForm, useStudioForm } from '../studio-form.js';
import { Group, Segmented, Switch } from '../ui/basics.js';
import { FilesField } from '../ui/files.js';
import { AspectPicker, CharacterPicker, OptionPicker, StylePicker } from '../ui/pickers.js';
import { PromptField, RunBar, reference, useExtraPhotos } from './parts.js';

export const COUNTS = [1, 2, 3, 4].map((id) => ({ id, label: String(id) }));
const CARE_HINTS = {
  minimal: 'Самый скорый ответ, подходит для простых сцен',
  medium: 'Хорошо для большинства задач',
  high: 'Дольше, зато лучше со сложными сценами и надписями',
};

const photoLabel = (count) => (count > 1 ? `Создать ${photos(count)}` : 'Создать фото');

export function PhotoForm(props) {
  return useFree() ? html`<${FreePhoto} ...${props} />` : html`<${PaidPhoto} ...${props} />`;
}

/** The free service draws from words only, in one size. */
function FreePhoto({ onStarted }) {
  const [form, patch] = useStudioForm('photo');
  const { count, styleId, enhance } = form;
  const aspectRatio = oneOf(FREE_ASPECTS, form.aspectRatio, '1:1');
  const request = { type: 'image', prompt: form.prompt.trim(), params: { aspectRatio, count }, inputs: [], styleId, characterIds: [], enhance };
  return html`<form class="form" onSubmit=${(event) => event.preventDefault()}>
    <${PromptField} kind="image" label="Что должно быть на фото" form=${form} patch=${patch} placeholder="Кофейная чашка на деревянном столе у окна, утренний свет, пар над кофе" />
    <${AspectPicker} label="Формат" options=${FREE_ASPECTS} value=${aspectRatio} onChange=${(value) => patch({ aspectRatio: value })} />
    <${Group} label="Сколько вариантов" hint=${count > 1 ? `Фото появятся по одному: бесплатный сервис делает следующее примерно через ${FREE.imageIntervalS} секунд` : null}>
      <${Segmented} label="Сколько вариантов" options=${COUNTS} value=${count} onChange=${(value) => patch({ count: value })} />
    <//>
    <${StylePicker} value=${styleId} media="image" onChange=${(value) => patch({ styleId: value })} />
    <${RunBar}
      label=${photoLabel(count)}
      note="Бесплатно. Описание уйдёт на pollinations.ai, для перевода может уйти в MyMemory"
      request=${request}
      inputCount=${0}
      problem=${request.prompt ? null : 'Опишите, что должно быть на фото.'}
      onStarted=${onStarted}
    />
  </form>`;
}

function PaidPhoto({ onStarted }) {
  const [form, patch] = useStudioForm('photo');
  const extra = useExtraPhotos(form);
  const { aspectRatio, size, count, transparent, thinking } = form;
  const request = {
    type: 'image',
    prompt: form.prompt.trim(),
    params: { aspectRatio, size, count, transparent, thinking },
    inputs: form.refs.map(reference),
    styleId: form.styleId,
    characterIds: form.characterIds,
    enhance: form.enhance,
  };
  return html`<form class="form" onSubmit=${(event) => event.preventDefault()}>
    <${PromptField} kind="image" label="Что должно быть на фото" form=${form} patch=${patch} placeholder="Рыжий кот спит на подоконнике, за окном дождь, мягкий вечерний свет" />
    <${FilesField}
      label="Примеры"
      hint="Человек, вещь, место или настроение. В описании скажите, что взять с каждого фото."
      ids=${form.refs}
      max=${LIMITS.imageRefsMax}
      uploadsKey="studio:photo"
      change=${(update) => patchStudioForm('photo', { refs: update(getStudioForm('photo').refs) })}
    />
    <${AspectPicker} label="Формат" options=${IMAGE_ASPECTS} value=${aspectRatio} auto="Модель выберет сама" onChange=${(value) => patch({ aspectRatio: value })} />
    <${OptionPicker} label="Качество" options=${IMAGE_SIZES} value=${size} onChange=${(value) => patch({ size: value })} />
    <${Group} label="Сколько вариантов">
      <${Segmented} label="Сколько вариантов" options=${COUNTS} value=${count} onChange=${(value) => patch({ count: value })} />
    <//>
    <div class="picks-column">
      <${StylePicker} value=${form.styleId} media="image" onChange=${(styleId) => patch({ styleId })} />
      <${CharacterPicker} value=${form.characterIds} onChange=${(characterIds) => patch({ characterIds })} />
    </div>
    <${Group} label="Тщательность" hint=${CARE_HINTS[thinking]}>
      <${Segmented} label="Тщательность" options=${THINKING_LEVELS} value=${thinking} onChange=${(value) => patch({ thinking: value })} />
    <//>
    <${Switch} label="Прозрачный фон" hint="Для наклеек, логотипов и карточек товара" checked=${transparent} onChange=${(value) => patch({ transparent: value })} />
    <${RunBar}
      label=${photoLabel(count)}
      request=${request}
      inputCount=${form.refs.length + extra}
      problem=${request.prompt ? null : 'Опишите, что должно быть на фото.'}
      onStarted=${onStarted}
    />
  </form>`;
}
