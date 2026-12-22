import { useEffect, useRef, useState } from '../../vendor/preact-hooks.js';
import { LIMITS } from '../../shared/options.js';
import * as api from '../api.js';
import { attempt, isAnswering, sendMessage } from '../actions.js';
import { loadCharacters, loadStyles, useAssets } from '../data.js';
import { clearDraft, draftUploads, getDraft, moveNewDraft, patchDraft, useDraft } from '../drafts.js';
import { useFree } from '../engine.js';
import { cx, html } from '../html.js';
import { setComposerFocus } from '../job/places.js';
import { go } from '../router.js';
import { canListen, useSpeech } from '../speech.js';
import { getState, useStore } from '../store.js';
import { useUploads } from '../uploads.js';
import { Chip, ErrorNotice, GrowingText, IconButton, Segmented, Spinner } from '../ui/basics.js';
import { AttachMenu, FileTile, UploadTile } from '../ui/files.js';
import { Icon } from '../ui/icons.js';
import { useNames } from '../ui/pickers.js';
import { SettingsSheet, activeParams, chosenValues } from './settings-sheet.js';

const MODES = [
  { id: 'auto', label: 'Авто' },
  { id: 'image', label: 'Фото' },
  { id: 'video', label: 'Видео' },
];
const HINTS = {
  auto: 'Что сделать?',
  image: 'Опишите фото',
  video: 'Опишите видео',
};
/** Enter sends only where there is a real keyboard. */
const keyboard = matchMedia('(hover: hover) and (pointer: fine)');

/** The message box: text, files, choices, voice. What is typed survives a reload. */
export function Composer({ chatId, onSent }) {
  const draft = useDraft(chatId);
  const uploads = useUploads(draftUploads(chatId));
  const assets = useAssets(draft.assetIds);
  const names = useNames(draft);
  const free = useFree();
  const answering = useStore((s) => isAnswering(s, chatId));
  const [sheet, setSheet] = useState(false);
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const box = useRef(null);
  const spokenAfter = useRef('');
  const speech = useSpeech((spoken) => patchDraft(chatId, { text: [spokenAfter.current, spoken].filter(Boolean).join(' ') }));

  useEffect(() => {
    setComposerFocus(() => {
      const field = box.current;
      field?.focus();
      field?.setSelectionRange(field.value.length, field.value.length);
    });
    return () => setComposerFocus(() => {});
  }, []);
  useEffect(() => setError(null), [chatId]);
  // Names of a remembered style or character are needed for the labels.
  useEffect(() => {
    if (draft.styleId && !getState().styles) loadStyles().catch(() => {});
    if (draft.characterIds.length && !getState().characters) loadCharacters().catch(() => {});
  }, [draft.styleId, draft.characterIds.length]);

  const room = LIMITS.attachmentsMax - draft.assetIds.length;
  const addFiles = (files) => uploads.add(files, { room });
  const isEmpty = !draft.text.trim() && draft.assetIds.length === 0 && uploads.items.length === 0;
  const tooLong = draft.text.length > LIMITS.messageMaxChars;
  const canSend = !isEmpty && !uploads.failed && !tooLong && !sending && !answering;

  const send = async () => {
    if (!canSend) return;
    speech.stop();
    setError(null);
    setSending(true);
    try {
      await uploads.finished();
      const { text, assetIds, mode, styleId, characterIds, params } = getDraft(chatId);
      const chat = await sendMessage({ chatId, text: text.trim(), assetIds, mode, styleId, characterIds, params: activeParams({ mode, params }) });
      if (chatId) clearDraft(chatId);
      else {
        moveNewDraft(chat.id);
        go(`/chat/${chat.id}`, { replace: true });
      }
      onSent?.();
    } catch (problem) {
      setError(problem);
    } finally {
      setSending(false);
    }
  };
  const stop = () => {
    const { threads, messages } = getState();
    const id = threads[chatId].ids.findLast((item) => messages[item]?.status === 'streaming');
    if (id) attempt(() => api.stopMessage(id));
  };
  const onKeyDown = (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || !keyboard.matches) return;
    event.preventDefault();
    send();
  };
  const onPaste = (event) => {
    if (event.clipboardData.files.length === 0) return;
    event.preventDefault();
    addFiles([...event.clipboardData.files]);
  };
  const listen = () => {
    spokenAfter.current = draft.text.trim();
    speech.start();
  };

  const chips = chosenValues(draft, names);
  const files = assets.length + uploads.items.length > 0;
  return html`<div class="composer">
    ${error ? html`<${ErrorNotice} error=${error} onRetry=${send} />` : null}
    <div class="composer__bar">
      <${Segmented} compact label="Что сделать" options=${MODES} value=${draft.mode} onChange=${(mode) => patchDraft(chatId, { mode })} />
      <${Chip} icon="sliders" aria-haspopup="dialog" active=${chips.length > 0} onClick=${() => setSheet(true)}>Формат<//>
    </div>
    ${chips.length
      ? html`<div class="composer__chips">
          ${chips.map((chip) => html`<${Chip} key=${chip.key} icon=${chip.icon} removeLabel=${`Убрать: ${chip.label}`} onRemove=${() => patchDraft(chatId, chip.patch)}>${chip.label}<//>`)}
        </div>`
      : null}
    <form class="composer__box" onSubmit=${(event) => (event.preventDefault(), send())}>
      ${files
        ? html`<div class="composer__files">
            ${assets.map((asset) => html`<${FileTile} key=${asset.id} asset=${asset} siblings=${assets} onRemove=${() => patchDraft(chatId, { assetIds: draft.assetIds.filter((id) => id !== asset.id) })} />`)}
            ${uploads.items.map((item) => html`<${UploadTile} key=${item.key} item=${item} list=${uploads} />`)}
          </div>`
        : null}
      <div class="composer__line">
        <${AttachMenu}
          kinds=${['image', 'video']}
          room=${room - uploads.items.length}
          onFiles=${addFiles}
          onPick=${(items) => patchDraft(chatId, { assetIds: [...new Set([...getDraft(chatId).assetIds, ...items.map(({ id }) => id)])] })}
          trigger=${(props) => html`<${IconButton} icon="attach" label="Прикрепить фото или видео" disabled=${room <= 0} ...${props} />`}
        />
        <${GrowingText}
          inputRef=${box}
          class="composer__text"
          minRows=${1}
          value=${draft.text}
          onInput=${(text) => patchDraft(chatId, { text })}
          placeholder=${speech.listening ? 'Говорите' : free && draft.mode === 'video' ? 'Приложите фото' : HINTS[draft.mode]}
          aria-label="Сообщение ассистенту"
          aria-invalid=${tooLong ? 'true' : undefined}
          enterkeyhint=${keyboard.matches ? 'send' : 'enter'}
          onKeyDown=${onKeyDown}
          onPaste=${onPaste}
        />
        ${canListen && (speech.listening || (!draft.text.trim() && !answering))
          ? html`<${IconButton}
              icon=${speech.listening ? 'stop' : 'mic'}
              label=${speech.listening ? 'Закончить диктовку' : 'Надиктовать'}
              active=${speech.listening}
              class=${speech.listening ? 'is-listening' : ''}
              onClick=${speech.listening ? speech.stop : listen}
            />`
          : null}
        ${answering
          ? html`<button type="button" class="send is-stop" aria-label="Остановить ответ" title="Остановить ответ" onClick=${stop}><${Icon} name="stop" /></button>`
          : html`<button type="submit" class=${cx('send', canSend && 'is-ready')} aria-label="Отправить" title="Отправить" disabled=${!canSend}>
              ${sending ? html`<${Spinner} />` : html`<${Icon} name="arrow-up" />`}
            </button>`}
      </div>
      ${tooLong ? html`<p class="field__error" role="alert">Слишком длинно: ${draft.text.length} из ${LIMITS.messageMaxChars} символов.</p>` : null}
    </form>
    ${sheet ? html`<${SettingsSheet} chatId=${chatId} draft=${draft} onClose=${() => setSheet(false)} />` : null}
  </div>`;
}
