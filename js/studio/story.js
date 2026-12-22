/** A narrated story film: text, scenes, voice. Only the version for a phone (web/) can make it. */
import { useEffect, useState } from '../../vendor/preact-hooks.js';
import { FREE } from '../../shared/options.js';
import { LANGUAGES, STORY, STORY_EXAMPLES, VOICES, guessDuration, languageOf, splitScenes, voiceFor } from '../../shared/story.js';
import { retryJob } from '../actions.js';
import * as api from '../api.js';
import { useAsset } from '../data.js';
import { html } from '../html.js';
import { getStudioForm, patchStudioForm, useStudioForm } from '../studio-form.js';
import { useStore } from '../store.js';
import { aboutSeconds, count } from '../text.js';
import { Button, Group, GrowingText, IconButton, Notice, Segmented, Switch, TextArea, TextField } from '../ui/basics.js';
import { FilesField } from '../ui/files.js';
import { Icon } from '../ui/icons.js';
import { RunBar } from './parts.js';

const newKey = () => Math.random().toString(36).slice(2, 10);
const aboutTime = (value) => (value < 90 ? aboutSeconds(Math.ceil(value / 10) * 10) : `около\u00A0${Math.round(value / 60)}\u00A0мин`);

/** Scenes of a text; what was already chosen for the same words stays. */
function scenesFrom(text, before = []) {
  return splitScenes(text).map(({ text: words, title }) => {
    const known = before.find((scene) => scene.text === words);
    return known ?? { key: newKey(), text: words, title, picture: '', assetId: null };
  });
}

/** Changes the newest state: a photo may finish loading after other changes. */
const changeScenes = (update) => patchStudioForm('story', { scenes: update(getStudioForm('story').scenes ?? []) });
const changeScene = (key, patch) => changeScenes((scenes) => scenes.map((scene) => (scene.key === key ? { ...scene, ...patch } : scene)));

export function StoryForm({ onStarted }) {
  const [form, patch] = useStudioForm('story');
  const scenes = form.scenes ?? scenesFrom(form.text, form.kept);
  const words = form.scenes ? scenes.map(({ text }) => text).join('\n') : form.text;
  const language = form.language ?? languageOf(words);
  const voice = voiceFor(language, form.voiceId);
  const saved = useSavedVoices();

  const useExample = ({ text }) => patch({ text, scenes: scenesFrom(text), kept: [], language: null, voiceId: null });
  const problem =
    scenes.filter(({ text }) => text.trim()).length === 0
      ? 'Напишите текст истории или возьмите готовый пример.'
      : scenes.length > STORY.scenesMax
        ? `Сцен получилось ${scenes.length}, а помещается не больше ${STORY.scenesMax}. Удалите лишние или сократите текст.`
        : null;
  const request = {
    type: 'video',
    prompt: words.trim(),
    params: { aspectRatio: '9:16', resolution: '720p' },
    inputs: [],
    story: { scenes: scenes.map(({ text, title, picture, assetId }) => ({ text, title, picture, assetId })), language, voiceId: voice.id, music: form.music, subtitles: form.subtitles },
  };

  return html`<form class="form" onSubmit=${(event) => event.preventDefault()}>
    <div class="about">
      <h2 class="about__title">История с озвучкой</h2>
      <p class="muted">Вы пишете текст, а получается вертикальный ролик: картинка на каждую фразу, голос, слова на экране и тихая музыка. Картинки рисует нейросеть, люди на них не двигаются, движется камера.</p>
    </div>
    <${Latest} onShow=${onStarted} />
    ${form.scenes
      ? html`<${Scenes} scenes=${scenes} onBack=${() => patch({ text: scenes.map(({ text }) => text).join('\n'), kept: scenes, scenes: null })} />`
      : html`<div class="stack stack--s">
          <${TextArea}
            label="Текст истории"
            hint="Каждое предложение или два коротких станут сценой. Лучше всего 6–12 сцен."
            value=${form.text}
            onInput=${(text) => patch({ text })}
            placeholder="Елестетіңізші. Бір түнде бүкіл қалада жарық сөнді."
            maxlength=${STORY.textMaxChars}
            minRows=${5}
          />
          <div class="story__examples">
            <span class="small muted">Готовые примеры:</span>
            ${STORY_EXAMPLES.map((example) => html`<${Button} key=${example.id} size="s" onClick=${() => useExample(example)}>${example.label}<//>`)}
          </div>
          ${scenes.length > 0 ? html`<div><${Button} icon="list" onClick=${() => patch({ scenes })}>Посмотреть сцены (${scenes.length})<//></div>` : null}
        </div>`}
    <${Group} label="Язык" hint=${form.language ? null : 'Определяется по буквам, можно поправить'}>
      <${Segmented} label="Язык" options=${LANGUAGES} value=${language} onChange=${(value) => patch({ language: value, voiceId: null })} />
    <//>
    <${Group} label="Голос" hint=${voiceHint(voice, saved)}>
      <${Segmented}
        label="Голос"
        options=${VOICES.filter((item) => item.language === language).map(({ id, label, note }) => ({ id, label, note }))}
        value=${voice.id}
        onChange=${(voiceId) => patch({ voiceId })}
      />
    <//>
    <div class="stack stack--s">
      <${Switch} label="Музыка" hint="Тихая, её сочиняет сам телефон" checked=${form.music} onChange=${(music) => patch({ music })} />
      <${Switch} label="Слова на экране" checked=${form.subtitles} onChange=${(subtitles) => patch({ subtitles })} />
    </div>
    ${scenes.length > 0 && !problem ? html`<${Forecast} scenes=${scenes} voice=${voice} />` : null}
    <${RunBar}
      label="Создать историю"
      note=${scenes.length > 0 && scenes.every(({ assetId }) => assetId)
        ? 'Бесплатно. Тексты и фото никуда не отправляются, голос и ролик делает сам телефон.'
        : 'Бесплатно. Тексты сцен уйдут на перевод в MyMemory и в pollinations.ai. Голос и ролик делает сам телефон.'}
      request=${request}
      inputCount=${0}
      problem=${problem}
      onStarted=${onStarted}
    />
  </form>`;
}

/** The results are far below this long form, so an unfinished story is told about here too. */
function Latest({ onShow }) {
  const job = useStore((s) => s.studioJobs?.map((id) => s.jobs[id]).find((other) => other?.story));
  if (!job || !['queued', 'running', 'failed'].includes(job.status)) return null;
  const failed = job.status === 'failed';
  const { scenes } = job.story;
  const ready = scenes.filter(({ assetId, madeId }) => assetId || madeId).length;
  const go = async () => {
    if (failed) await retryJob(job);
    onShow();
  };
  return html`<${Notice}
    tone=${failed ? 'warning' : 'plain'}
    title=${failed ? 'Последняя история не закончена' : 'История готовится'}
    action=${html`${failed ? html`<${Button} size="s" icon="retry" onClick=${go}>Продолжить<//>` : null}<${Button} size="s" onClick=${onShow}>Показать<//>`}
  >Готово картинок: ${ready} из ${scenes.length}.<//>`;
}

function useSavedVoices() {
  const [saved, setSaved] = useState([]);
  useEffect(() => void api.listVoices?.().then((answer) => setSaved(answer.saved), () => {}), []);
  return saved;
}

function voiceHint({ id, loadMb, heavy }, saved) {
  if (saved.includes(id)) return heavy ? 'Уже скачан. Считает долго, на слабом телефоне может не хватить памяти.' : 'Уже скачан, голос делается прямо в телефоне.';
  const load = `Первый раз скачается до ${loadMb} МБ, потом голос останется в телефоне. Лучше через Wi-Fi.`;
  return heavy ? `${load} Этот голос считает в несколько раз дольше, и слабому телефону может не хватить памяти.` : load;
}

function Forecast({ scenes, voice }) {
  const length = guessDuration(scenes, voice);
  const pictures = scenes.filter(({ assetId }) => !assetId).length;
  return html`<div class="story__forecast small">
    <p><strong class="numbers">Ролик ${aboutSeconds(Math.round(length))}, ${count(scenes.length, 'сцена', 'сцены', 'сцен')}.</strong>${length > STORY.goodDurationS ? ' Для коротких видео это длинновато.' : ''}</p>
    ${pictures > 0
      ? html`<p class="muted">Картинки займут ${aboutTime(pictures * FREE.imageIntervalS)}: сервис рисует одну примерно за ${FREE.imageIntervalS} секунд. Не закрывайте страницу. Если работа прервётся, готовые картинки сохранятся, и можно нажать «Повторить».</p>`
      : html`<p class="muted">Все фото свои, ждать картинки не нужно.</p>`}
  </div>`;
}

function Scenes({ scenes, onBack }) {
  const move = (index, step) =>
    changeScenes((now) => {
      const next = [...now];
      [next[index], next[index + step]] = [next[index + step], next[index]];
      return next;
    });
  return html`<${Group} label="Сцены" aside=${html`<${Button} size="s" kind="quiet" icon="edit" onClick=${onBack}>Весь текст<//>`}>
    <ol class="scenes">
      ${scenes.map(
        (scene, index) => html`<${Scene}
          key=${scene.key}
          scene=${scene}
          number=${index + 1}
          onUp=${index > 0 && (() => move(index, -1))}
          onDown=${index < scenes.length - 1 && (() => move(index, 1))}
        />`,
      )}
    </ol>
    ${scenes.length < STORY.scenesMax
      ? html`<div><${Button} size="s" icon="plus" onClick=${() => changeScenes((now) => [...now, { key: newKey(), text: '', title: '', picture: '', assetId: null }])}>Добавить сцену<//></div>`
      : null}
  <//>`;
}

function Scene({ scene, number, onUp, onDown }) {
  const { key, text, title, picture, assetId } = scene;
  const { gone } = useAsset(assetId);
  useEffect(() => void (gone && changeScene(key, { assetId: null })), [gone]);
  const about = [assetId ? 'своё фото' : picture ? 'своё описание' : 'картинка по тексту', title && `надпись «${title}»`].filter(Boolean).join(', ');
  return html`<li class="scene">
    <div class="scene__head">
      <span class="scene__number numbers">Сцена ${number}</span>
      <${IconButton} size="s" icon="arrow-up" label=${`Сцену ${number} выше`} disabled=${!onUp} onClick=${onUp || undefined} />
      <${IconButton} size="s" icon="arrow-down" label=${`Сцену ${number} ниже`} disabled=${!onDown} onClick=${onDown || undefined} />
      <${IconButton} size="s" icon="trash" label=${`Удалить сцену ${number}`} onClick=${() => changeScenes((now) => now.filter((other) => other.key !== key))} />
    </div>
    <${GrowingText} class="input textarea" aria-label=${`Текст сцены ${number}`} minRows=${2} maxlength=${STORY.sceneMaxChars} value=${text} onInput=${(value) => changeScene(key, { text: value })} />
    <details class="scene__more">
      <summary><${Icon} name="image" size=${18} /><span>${about}</span><${Icon} name="chevron-down" size=${18} /></summary>
      <div class="scene__fields">
        <${FilesField}
          label="Своё фото"
          hint="Без него картинку нарисует бесплатный сервис"
          ids=${assetId ? [assetId] : []}
          max=${1}
          uploadsKey=${`story:${key}`}
          change=${(update) => {
            const now = getStudioForm('story').scenes?.find((other) => other.key === key)?.assetId;
            changeScene(key, { assetId: update(now ? [now] : []).at(-1) ?? null });
          }}
          addLabel="Фото"
        />
        ${assetId
          ? null
          : html`<${TextField} label="Что на картинке, если не по тексту" hint="Описание по-английски уйдёт без перевода" value=${picture} maxlength=${STORY.pictureMaxChars} onInput=${(value) => changeScene(key, { picture: value })} />`}
        <${TextField} label="Большая надпись вверху, если нужна" value=${title} maxlength=${STORY.titleMaxChars} onInput=${(value) => changeScene(key, { title: value })} placeholder="Бір айдан кейін" />
      </div>
    </details>
  </li>`;
}

/** The form filled from a finished, stopped or failed job; pictures that exist are used again. */
export const storyForm = ({ story, prompt }) => ({
  ...{ text: prompt, kept: [], language: story.language, voiceId: story.voiceId, music: story.music, subtitles: story.subtitles },
  scenes: story.scenes.map(({ text, title, picture, assetId, madeId }) => ({ key: newKey(), text, title, picture, assetId: assetId ?? madeId })),
});
