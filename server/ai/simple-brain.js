/**
 * The assistant without any key: understands simple Russian commands by their
 * words, uses the same tools as the others and never touches the network. It
 * says openly that it is not a neural network and how to get a smarter one.
 */
import { FREE } from '../../shared/options.js';
import { AppError } from '../errors.js';
import { stopIfAborted } from './brain-tools.js';
import { description, findIntent, findSettings, noteFrom, storyFrom, titleOf } from './free/commands.js';

const INTRO =
  'Я понимаю только простые команды. Чтобы разговаривать свободно, добавьте в настройках бесплатный ключ Gemini, оплата для него не нужна.';
const HELP =
  'Напишите, что хотите увидеть, например «нарисуй маяк на закате, вертикально» или «3 фото уютной кухни». Я могу собрать из фото ролик с движением: «сделай видео с морем на 10 секунд», а к своим фото напишите «оживи». Ещё понимаю «запомни, что я люблю пастельные цвета».';
const STORY_HELP =
  'А ещё делаю истории с голосом: напишите «сделай историю:» и дальше текст, по-русски или по-казахски («тарих: …»). Каждая фраза станет сценой с картинкой.';
const NEEDS_PAID = 'В бесплатном режиме этого нет, нужен платный ключ Google.';

/** What the free mode cannot do, and what it can do instead. */
const impossible = (NEEDS_PAID) => ({
  upscale: `Увеличить фото не получится. ${NEEDS_PAID}`,
  cutout: `Убрать фон не получится. ${NEEDS_PAID}`,
  extend: `Продлить видео не получится. ${NEEDS_PAID} Могу собрать новый ролик из фото до ${FREE.videoDuration.max} секунд.`,
  edit: `Изменить готовое фото не получится. ${NEEDS_PAID} Могу сделать новое по описанию или оживить это: напишите «оживи».`,
});

export class SimpleBrain {
  id = 'simple';
  model = 'simple';
  #intro;
  #impossible;
  #help;
  #stories;

  /** @param {{intro?:string, needsPaid?:string, stories?:boolean}} [options] the version without a server has no settings for keys, but makes films with a voice */
  constructor({ intro = INTRO, needsPaid = NEEDS_PAID, stories = false } = {}) {
    this.#stories = stories;
    this.#help = stories ? `${HELP}\n\n${STORY_HELP}` : HELP;
    this.#intro = intro;
    this.#impossible = impossible(needsPaid);
  }

  /**
   * `message` is what the person sent: `{ text, mode, attachments:[{id, kind, title}], recent:[{id, kind, title, prompt}] }`,
   * newest files first. Without it only the words from `content` are known.
   */
  async runTurn({ state, content = [], message, tools = [], callTool, onText, onStatus, signal }) {
    stopIfAborted(signal);
    onStatus?.(null);
    const request = { text: textOf(content), mode: 'auto', attachments: [], recent: [], ...message };
    const reply = await this.#act(request, async (name, args) => {
      const result = await callTool({ id: `simple_${name}`, name, args: onlyKnown(tools, name, args) });
      stopIfAborted(signal);
      return result;
    });
    const isNew = !state?.introduced;
    onText([reply.text, (isNew || reply.explain) && this.#intro].filter(Boolean).join('\n\n'));
    return { state: { v: 1, introduced: true }, usd: 0, stopReason: 'done' };
  }

  /** Better descriptions and learning from pictures need a real model. */
  async json() {
    throw new AppError('ai_not_configured', {
      message: 'Для этого ассистенту нужен ключ Gemini. Он бесплатный, оплата не нужна. Добавьте его в настройках.',
      action: { label: 'Получить ключ', url: 'https://aistudio.google.com/apikey' },
    });
  }

  async probe() {
    return { ok: true };
  }

  async #act({ text, mode, attachments, recent }, callTool) {
    const photos = attachments.filter(({ kind }) => kind === 'image');
    const story = this.#stories ? storyFrom(text) : null;
    if (story !== null) return this.#story(story, callTool);
    const intent = decide(findIntent(text), { text, mode, photos, hasFiles: attachments.length > 0 });
    if (intent === 'greeting') return { text: `Здравствуйте. ${this.#help}` };
    if (intent === 'thanks') return { text: 'Пожалуйста. Если захотите что-то ещё, просто напишите.' };
    if (intent === 'help') return { text: this.#help, explain: true };
    if (intent === 'forget') return { text: 'Удалить заметку можно в разделе «Обучение».' };
    if (this.#impossible[intent]) return { text: this.#impossible[intent] };

    if (intent === 'remember') {
      const note = noteFrom(text);
      if (note.text.length < 2) return { text: 'Напишите, что запомнить, например «запомни, что я люблю тёплый свет».' };
      return done(await callTool('remember', note), 'Запомнил. Посмотреть и поправить можно в разделе «Обучение».');
    }
    if (intent === 'animate') return this.#animate({ text, photos, recent }, callTool);
    if (intent === 'video') return this.#video({ text, photos }, callTool);
    return this.#photo({ text, intent, recent }, callTool);
  }

  async #photo({ text, intent, recent }, callTool) {
    const said = findSettings(text);
    const earlier = intent === 'variant' ? recent.find(({ kind, prompt }) => kind === 'image' && prompt) : null;
    const wish = earlier?.prompt ?? description(text);
    if (!wish || (intent === 'variant' && !earlier)) return { text: 'Опишите, что должно быть на фото, например «рыжий кот на подоконнике».' };
    const result = await callTool('create_image', {
      prompt: wish,
      title: earlier?.title || titleOf(wish),
      aspect_ratio: said.aspectRatio,
      count: said.count,
    });
    return done(result, intent === 'variant' ? 'Вот ещё один вариант.' : 'Готово. Чтобы собрать из фото ролик, напишите «оживи».');
  }

  /** Attached photos move; without them the latest photo of the chat does. */
  async #animate({ text, photos, recent }, callTool) {
    const chosen = photos.length > 0 ? photos.slice(0, FREE.videoPhotosMax) : recent.filter(({ kind }) => kind === 'image').slice(0, 1);
    if (chosen.length === 0) return { text: 'Прикрепите фото, которое нужно оживить.' };
    return this.#clip({ text, prompt: text, title: chosen[0].title || 'Движение из фото', photos: chosen }, callTool);
  }

  async #video({ text, photos }, callTool) {
    if (photos.length > 0) return this.#animate({ text, photos, recent: [] }, callTool);
    const wish = description(text);
    if (!wish) return { text: 'Напишите, что должно быть в ролике, или прикрепите до шести фото.' };
    return this.#clip({ text, prompt: wish, title: titleOf(wish), photos: [] }, callTool);
  }

  async #story(text, callTool) {
    if (!text) return { text: 'Сам я историю не придумываю, нужен ваш текст. Напишите его после двоеточия, например «сделай историю: Представьте. Однажды утром в пустыню вернулось море». Готовые примеры и выбор голоса есть в «Студии», вкладка «История».' };
    const result = await callTool('create_story', { text });
    return done(result, 'Порядок такой: сначала перевод и голос, потом картинки по одной, потом ролик. Когда всё получится, он появится здесь сам. Поменять голос, фото и сцены можно в «Студии», вкладка «История».');
  }

  async #clip({ text, prompt, title, photos }, callTool) {
    const said = findSettings(text);
    const isTall = said.aspectRatio && ratio(said.aspectRatio) < 1;
    const result = await callTool('create_video', {
      prompt,
      title,
      first_frame_id: photos.length === 1 ? photos[0].id : undefined,
      reference_ids: photos.length > 1 ? photos.map(({ id }) => id) : undefined,
      aspect_ratio: said.aspectRatio ? (isTall ? '9:16' : '16:9') : undefined,
      resolution: said.resolution,
      duration_s: said.durationS,
      motion: said.motion,
    });
    const how = photos.length > 0 ? 'Собираю движение из фото' : 'Сначала сделаю фото, потом добавлю к нему движение';
    return done(result, `${how}. Ролик появится здесь сам.`);
  }
}

/** What to do when words, attached files and the button next to the message box say different things. */
function decide(intent, { text, mode, photos, hasFiles }) {
  if (['remember', 'forget', 'greeting', 'thanks', 'animate', 'video', 'upscale', 'cutout', 'extend'].includes(intent)) return intent;
  if (mode === 'video') return text || photos.length > 0 ? 'video' : 'help';
  if (hasFiles) return 'edit';
  if (mode === 'image') return intent === 'variant' ? 'variant' : 'image';
  if (intent === 'question') return 'help';
  // "Кот в скафандре" without a command is still a wish for a photo.
  return intent ?? (text.split(/\s+/).length > 1 ? 'image' : 'help');
}

function done(result, text) {
  return result.isError ? { text: result.message ?? 'Не получилось это сделать. Попробуйте ещё раз.' } : { text };
}

/** Tool arguments are checked strictly, so settings that were not named are left out. */
function onlyKnown(tools, name, args) {
  const known = tools.find((tool) => tool.name === name)?.parameters?.properties;
  return Object.fromEntries(Object.entries(args).filter(([key, value]) => value !== undefined && (!known || key in known)));
}

function textOf(content) {
  return content.findLast((part) => part.type === 'text')?.text ?? '';
}

function ratio(aspectRatio) {
  const [width, height] = aspectRatio.split(':').map(Number);
  return width / height;
}
