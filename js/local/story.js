/**
 * A narrated story film: words into English, voice, pictures one after another,
 * then the film. Finished pictures are kept, so a repeat goes on from there.
 */
import { AppError } from '../../server/errors.js';
import { FREE } from '../../shared/options.js';
import { STORY, VOICES, guessDuration, languageOf, sentencesOf, splitScenes, voiceFor } from '../../shared/story.js';
import * as assets from './assets.js';
import { makeFilm } from './film.js';
import { SOUND_RATE } from './sound.js';
import * as store from './store.js';
import { textField } from './teach.js';
import { tell } from './voices.js';

/** The same words in every description make the pictures look like one film. */
const filmLook = (english) =>
  `Cinematic film still, vertical frame. ${english.replace(/[.\s]+$/, '')}. Realistic, soft natural light, muted teal and warm tones, gentle haze, shallow depth of field, 35mm film. No text, no letters.`;

const refuse = (message) => {
  throw new AppError('validation', { message });
};

/** Checks what the form or the chat asks for. @returns fields of a job */
export function checkStory({ text = '', scenes, language, voiceId = null, music = true, subtitles = true }) {
  const list = (scenes?.length ? scenes : splitScenes(textField(text, STORY.textMaxChars)))
    .map((scene) => ({
      text: textField(scene.text ?? '', STORY.sceneMaxChars),
      title: textField(scene.title ?? '', STORY.titleMaxChars),
      picture: textField(scene.picture ?? '', STORY.pictureMaxChars),
      assetId: scene.assetId ?? null,
      madeId: null,
    }))
    .filter((scene) => sentencesOf(scene.text).length > 0);
  if (list.length === 0) refuse('Напишите текст истории.');
  if (list.length > STORY.scenesMax) refuse(`Получилось сцен: ${list.length}, а в один ролик помещается не больше ${STORY.scenesMax}. Сократите текст или соедините короткие сцены.`);
  for (const { assetId } of list) if (assetId && assets.find(assetId).kind !== 'image') refuse('В сцену можно поставить только фото.');
  const words = list.map((scene) => scene.text).join('\n');
  const spoken = ['kk', 'ru'].includes(language) ? language : languageOf(words);
  const voice = voiceFor(spoken, voiceId);
  return {
    ...{ prompt: words, inputs: [], styleId: null },
    params: { aspectRatio: '9:16', resolution: '720p', durationS: Math.round(guessDuration(list, voice)), motion: 'auto' },
    story: { scenes: list, language: spoken, voiceId: voice.id, music: Boolean(music), subtitles: Boolean(subtitles) },
  };
}

/** From one message of the chat. */
export const storyFromText = (text) => ({ type: 'video', prompt: text, story: { text } });

/**
 * @param {object} job
 * @param {{signal:AbortSignal, onStage:(text:string) => void, toEnglish:(text:string, language:string) => Promise<string>,
 *   draw:(prompt:string, scene:object, onStage:(text:string) => void) => Promise<object>, inLine:(work:() => Promise<any>) => Promise<any>}} tools
 */
export async function makeStory(job, { signal, onStage, toEnglish, draw, inLine }) {
  const { language, voiceId, music, subtitles } = job.story;
  const scenes = () => store.get('jobs', job.id).story.scenes;
  const pictureOf = ({ assetId, madeId }) => [assetId, madeId].find((id) => id && store.get('assets', id));
  const missing = scenes().filter((scene) => !pictureOf(scene));

  // All words first: when the translator has nothing left today, that is known before the long wait.
  const prompts = new Map();
  for (const scene of missing) {
    const words = scene.picture || scene.text;
    if (languageOf(words) === 'kk' || /[а-яё]/i.test(words)) onStage(`Переводим описания: ${prompts.size + 1} из ${missing.length}`);
    prompts.set(scene, filmLook(await toEnglish(words, scene.picture ? languageOf(words) : language)));
  }

  const voice = VOICES.find(({ id }) => id === voiceId);
  const parts = scenes().map((scene) => ({ title: scene.title, sentences: sentencesOf(scene.text) }));
  const told = await tell({ voice, scenes: parts, music, signal, onStage });

  const left = timeLeft();
  for (const index of scenes().keys()) {
    const scene = scenes()[index];
    if (pictureOf(scene)) continue;
    // Its photo was there at the start and has been deleted since.
    if (!prompts.has(scene)) throw new AppError('asset_missing');
    const say = () => {
      const more = scenes().filter((other) => !pictureOf(other)).length;
      onStage(`Картинка ${index + 1} из ${scenes().length}, на картинки ещё около ${left.of(more)}`);
    };
    say();
    const made = await draw(prompts.get(scene), scene, say);
    left.done();
    if (signal.aborted) throw new AppError('cancelled');
    store.change('jobs', job.id, { story: { ...job.story, scenes: scenes().with(index, { ...scene, madeId: made.id }) } });
  }

  const photos = scenes().map((scene) => assets.fileOf(pictureOf(scene)));
  if (photos.some((photo) => !photo)) throw new AppError('asset_missing');
  let shown = -1;
  const onProgress = (share) => {
    const percent = Math.floor(share * 20) * 5;
    if (percent > shown) onStage(`Собираем ролик: ${(shown = percent)}%`);
  };
  onStage('Собираем ролик');
  return inLine(() => makeFilm({ photos, plan: told, sound: { samples: told.sound, rate: SOUND_RATE }, subtitles, signal, onProgress }));
}

/** The rule of the service at first, then what this visit really shows. */
function timeLeft() {
  let since = Date.now();
  const took = [];
  return {
    done: () => {
      took.push((Date.now() - since) / 1000);
      since = Date.now();
    },
    of: (count) => {
      const usual = took.length > 1 ? took.slice(1).reduce((sum, value) => sum + value, 0) / (took.length - 1) : 0;
      const each = Math.max(FREE.imageIntervalS, usual);
      const seconds = Math.max(10, count * each - (Date.now() - since) / 1000);
      return seconds <= 50 ? `${Math.ceil(seconds / 10) * 10} с` : `${Math.ceil(seconds / 60)} мин`;
    },
  };
}
