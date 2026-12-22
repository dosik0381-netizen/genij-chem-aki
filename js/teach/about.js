import { useEffect, useRef, useState } from '../../vendor/preact-hooks.js';
import { DEFAULTS, FREE, IMAGE_ASPECTS, IMAGE_SIZES, LIMITS, VIDEO_ASPECTS, VIDEO_DURATION, VIDEO_RESOLUTIONS } from '../../shared/options.js';
import * as api from '../api.js';
import { attempt } from '../actions.js';
import { FREE_ASPECTS, FREE_RESOLUTIONS, isLocal, oneOf, useFree } from '../engine.js';
import { html } from '../html.js';
import { getState, setState, useStore } from '../store.js';
import { seconds } from '../text.js';
import { Button, ErrorNotice, Group, Segmented, Slider, Switch, TextArea } from '../ui/basics.js';
import { AspectPicker, OptionPicker } from '../ui/pickers.js';
import { loadMemories, useLoad } from '../data.js';
import { MemoryRow } from './memory.js';
import { KeyNotice, useIsSimple } from './needs-key.js';

const COUNTS = Array.from({ length: LIMITS.imageCountMax }, (_, i) => ({ id: i + 1, label: String(i + 1) }));
const RECENT = 3;

const EXAMPLES = [
  'Я пеку торты на заказ, фото нужны для Instagram. Люблю дневной свет и спокойный фон.',
  'Для карточек товара всегда белый фон и товар по центру.',
  'Отвечай коротко и сразу делай, вопросы задавай только если без них никак.',
  'Без текста на картинках, если я не прошу.',
];

/** Save a setting at once; put the old value back if the server refuses. */
async function savePrefs(patch) {
  const { user } = getState();
  const merged = { ...user.prefs, ...patch };
  for (const group of ['image', 'video']) if (patch[group]) merged[group] = { ...user.prefs[group], ...patch[group] };
  setState({ user: { ...user, prefs: merged } });
  const saved = await attempt(() => api.patchPrefs(patch));
  setState((s) => ({ user: saved ? saved.user : { ...s.user, prefs: user.prefs } }));
}

export function AboutYou() {
  const isFree = useFree();
  const isSimple = useIsSimple();
  const prefs = useStore((s) => s.user.prefs);
  const image = { ...DEFAULTS.image, aspectRatio: null, ...prefs.image };
  const video = { ...DEFAULTS.video, ...prefs.video };
  const resolution = isFree ? oneOf(FREE_RESOLUTIONS, video.resolution, DEFAULTS.video.resolution) : video.resolution;
  const setImage = (patch) => savePrefs({ image: patch });
  const setVideo = (patch) => savePrefs({ video: patch });
  return html`
    ${isLocal()
      ? html`<p class="lead">Выберите, какими обычно делать фото и ролики. Свои вкусы и правила добавьте в разделе «Память».</p>`
      : html`<p class="lead">Расскажите о себе и своих задачах. Ассистент учтёт это в каждом фото и видео.</p>
    <${Instructions} saved=${prefs.instructions} />
    <section class="panel">
      <h2 class="panel__title">Как работает ассистент</h2>
      ${isSimple ? html`<${KeyNotice}>С ключом Gemini ассистент сам проверяет результат, дополняет описания и запоминает важное.<//>` : html`
      <${Switch} label="Проверять результат" hint=${`Ассистент сам смотрит на фото и исправляет явные ошибки${isFree ? '' : '. Исправление стоит как ещё одно фото'}`} checked=${prefs.selfCheck} onChange=${(selfCheck) => savePrefs({ selfCheck })} />
      <${Switch} label="Улучшать описания" hint="Дополняет короткую фразу светом, ракурсом и деталями" checked=${prefs.autoEnhance} onChange=${(autoEnhance) => savePrefs({ autoEnhance })} />
      <${Switch} label="Запоминать самому" hint="Сохраняет важное из разговора. Всё можно удалить" checked=${prefs.autoMemory} onChange=${(autoMemory) => savePrefs({ autoMemory })} />`}
    </section>`}
    <${Remembered} />
    <section class="panel">
      <h2 class="panel__title">Обычные настройки фото</h2>
      <p class="muted">Их берут чат и студия, если вы не выбрали другое.</p>
      <${AspectPicker} label="Формат" options=${isFree ? FREE_ASPECTS : IMAGE_ASPECTS} value=${image.aspectRatio} auto=${isLocal() ? 'Квадрат, если не сказать иначе' : 'По смыслу запроса'} onChange=${(aspectRatio) => setImage({ aspectRatio })} />
      ${isFree ? null : html`<${OptionPicker} label="Качество" options=${IMAGE_SIZES} value=${image.size} onChange=${(size) => setImage({ size })} />`}
      <${Group} label="Сколько вариантов"><${Segmented} label="Сколько вариантов" options=${COUNTS} value=${image.count} onChange=${(count) => setImage({ count })} /><//>
    </section>
    <section class="panel">
      <h2 class="panel__title">Обычные настройки видео</h2>
      <${AspectPicker} label="Формат" options=${VIDEO_ASPECTS} value=${video.aspectRatio} onChange=${(aspectRatio) => setVideo({ aspectRatio })} />
      <${OptionPicker} label="Качество" options=${isFree ? FREE_RESOLUTIONS : VIDEO_RESOLUTIONS} value=${resolution} onChange=${(resolution) => setVideo({ resolution })} />
      <${LengthSetting} limits=${isFree ? FREE.videoDuration : VIDEO_DURATION} value=${video.durationS} onChange=${(durationS) => setVideo({ durationS })} />
    </section>
  `;
}

/** The latest notes, so that a person sees at once what the assistant already knows. */
function Remembered() {
  useLoad(loadMemories);
  const memories = useStore((s) => s.memories);
  if (!memories?.length) return null;
  return html`<section class="panel">
    <h2 class="panel__title">Что уже запомнил</h2>
    <ul class="memories">${memories.slice(0, RECENT).map((memory) => html`<${MemoryRow} key=${memory.id} memory=${memory} />`)}</ul>
    ${memories.length > RECENT ? html`<div><${Button} size="s" href="#/teach/memory">Вся память<//></div>` : null}
  </section>`;
}

/** Saved after a pause in typing, and when the person leaves the page. */
function Instructions({ saved }) {
  const [text, setText] = useState(saved);
  const [state, setLocal] = useState('saved'); // saved | typing | saving | error object
  const latest = useRef(text);
  const save = async () => {
    const value = latest.current.trim();
    if (value === getState().user?.prefs.instructions) return setLocal('saved');
    setLocal('saving');
    try {
      const { user } = await api.patchPrefs({ instructions: value });
      setState({ user });
      return setLocal(latest.current.trim() === value ? 'saved' : 'typing');
    } catch (error) {
      return setLocal(error);
    }
  };
  const change = (value) => {
    latest.current = value;
    setText(value);
    setLocal('typing');
  };
  useEffect(() => {
    if (state !== 'typing') return undefined;
    const timer = setTimeout(save, 900);
    return () => clearTimeout(timer);
  }, [text, state]);
  useEffect(() => () => void (latest.current.trim() !== getState().user?.prefs.instructions && save()), []);

  const failed = state instanceof Error;
  const label = { saved: text.trim() ? 'Сохранено' : '', typing: 'Пишете', saving: 'Сохраняю' }[state] ?? '';
  return html`<section class="panel">
    <${TextArea}
      label="Ваши пожелания"
      aside=${html`<span class="field__value" role="status">${label}</span>`}
      value=${text}
      onInput=${change}
      minRows=${5}
      maxlength=${LIMITS.instructionsMaxChars}
      placeholder="Кто вы, для чего вам фото и видео, что нравится, а чего делать не надо"
    />
    ${failed ? html`<${ErrorNotice} error=${state} onRetry=${save} />` : null}
    <div class="examples">
      <p class="small muted">Например. Нажмите, чтобы добавить:</p>
      ${EXAMPLES.filter((example) => !text.includes(example)).map(
        (example) => html`<${Button} key=${example} size="s" kind="quiet" icon="plus" class="examples__item" onClick=${() => change([text.trim(), example].filter(Boolean).join('\n'))}>${example}<//>`,
      )}
    </div>
  </section>`;
}

/** A slider sends many values on its way; only the last one is saved. */
function LengthSetting({ limits, value, onChange }) {
  const [now, setNow] = useState(value);
  useEffect(() => setNow(value), [value]);
  useEffect(() => {
    if (now === value) return undefined;
    const timer = setTimeout(() => onChange(now), 400);
    return () => clearTimeout(timer);
  }, [now]);
  return html`<${Slider} label="Длина" value=${now} min=${limits.min} max=${limits.max} format=${seconds} onInput=${setNow} />`;
}
