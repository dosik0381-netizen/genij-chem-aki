import { useState } from '../../vendor/preact-hooks.js';
import { CHARACTER_KINDS, LIMITS } from '../../shared/options.js';
import * as api from '../api.js';
import { attempt } from '../actions.js';
import { loadCharacters, useAssets, useLoad } from '../data.js';
import { patchDraft } from '../drafts.js';
import { html } from '../html.js';
import { focusComposer } from '../job/places.js';
import { go } from '../router.js';
import { getState, setState, useStore } from '../store.js';
import { openStudio } from '../studio-form.js';
import { Button, Checkbox, Empty, ErrorNotice, Group, Loading, Notice, Segmented, Spinner, TextArea, TextField } from '../ui/basics.js';
import { Dialog, ask } from '../ui/dialog.js';
import { FileTile, FilesField } from '../ui/files.js';
import { CharacterCover, kindIcon, kindName } from '../ui/pickers.js';
import { KeyNotice, useIsSimple } from './needs-key.js';

const put = (character) =>
  setState((s) => {
    const list = s.characters ?? [];
    const known = list.some((item) => item.id === character.id);
    return { characters: known ? list.map((item) => (item.id === character.id ? { ...item, ...character } : item)) : [character, ...list] };
  });

export function CharactersSection() {
  const { error, reload } = useLoad(loadCharacters);
  const characters = useStore((s) => s.characters);
  const [openId, setOpenId] = useState(null);
  const isSimple = useIsSimple();
  const open = characters?.find((item) => item.id === openId);
  const add = () => setState({ modal: { kind: 'character', assetIds: [] } });
  return html`
    <p class="lead">Герои выглядят одинаково на всех фото и видео: человек, питомец, товар или логотип.</p>
    ${isSimple ? html`<${KeyNotice}>Чтобы узнавать героев на фото, ассистенту нужен ключ Gemini.<//>` : null}
    ${characters ? null : error ? html`<${ErrorNotice} error=${error} onRetry=${reload} />` : html`<${Loading} />`}
    ${characters?.length === 0 && !isSimple
      ? html`<${Empty} title="Познакомьте ассистента с героями" action=${html`<${Button} kind="primary" icon="plus" onClick=${add}>Добавить героя<//>`}>Загрузите от одного до пяти фото, и потом просто называйте имя: «Боня на пляже».<//>`
      : null}
    ${characters?.length
      ? html`${isSimple ? null : html`<div><${Button} icon="plus" onClick=${add}>Добавить героя<//></div>`}
          <ul class="cast">
            ${characters.map(
              (item) => html`<li key=${item.id}>
                <button type="button" class="hero" onClick=${() => setOpenId(item.id)}>
                  <span class="hero__picture"><${CharacterCover} character=${item} /></span>
                  <span class="hero__text">
                    <span class="truncate">${item.name}</span>
                    <span class="small muted">${{ learning: 'изучаю фото', failed: 'не получилось' }[item.status] ?? kindName(item.kind)}</span>
                  </span>
                  ${item.status === 'learning' ? html`<${Spinner} />` : null}
                </button>
              </li>`,
            )}
          </ul>`
      : null}
    ${open ? html`<${CharacterView} key=${open.id} character=${open} onClose=${() => setOpenId(null)} />` : null}
  `;
}

function CharacterView({ character, onClose }) {
  const [form, setForm] = useState({ name: character.name, notes: character.notes });
  const [state, setLocal] = useState({ busy: false, error: null });
  const photos = useAssets(character.assetIds);
  const changed = form.name.trim() !== character.name || form.notes.trim() !== character.notes;
  const ready = character.status === 'ready';
  const save = async (event) => {
    event.preventDefault();
    setLocal({ busy: true, error: null });
    try {
      put((await api.patchCharacter(character.id, { name: form.name.trim(), notes: form.notes.trim() })).character);
      setLocal({ busy: false, error: null });
    } catch (error) {
      setLocal({ busy: false, error });
    }
  };
  const remove = async () => {
    if (!(await ask({ title: `Удалить героя «${character.name}»?`, text: 'Исходные фото останутся в галерее.', confirm: 'Удалить', danger: true }))) return;
    const ok = await attempt(async () => {
      await api.deleteCharacter(character.id);
      setState((s) => ({ characters: s.characters.filter((item) => item.id !== character.id) }));
      return true;
    });
    if (ok) onClose();
  };
  const inChat = () => {
    onClose();
    patchDraft(null, { characterIds: [character.id] });
    go('/chat');
    focusComposer();
  };
  const inStudio = () => {
    onClose();
    openStudio('photo', { characterIds: [character.id] });
  };
  return html`<${Dialog}
    title=${character.name}
    onClose=${onClose}
    footer=${ready ? html`<${Button} icon="chat" onClick=${inChat}>В чате<//><${Button} kind="primary" icon="studio" onClick=${inStudio}>Попробовать<//>` : null}
  >
    ${character.status === 'learning' ? html`<${Notice} title="Изучаю фото">Обычно это занимает меньше минуты. Окно можно закрыть.<//>` : null}
    ${character.status === 'failed' ? html`<${ErrorNotice} error=${character.error ?? { message: 'Не получилось изучить фото.' }} />` : null}
    <${Group} label=${kindName(character.kind)}><div class="files">${photos.map((asset) => html`<${FileTile} key=${asset.id} asset=${asset} siblings=${photos} />`)}</div><//>
    <form class="stack" onSubmit=${save}>
      <${TextField} label="Имя" value=${form.name} onInput=${(name) => setForm({ ...form, name })} maxlength="60" />
      <${TextArea} label="Заметки" value=${form.notes} onInput=${(notes) => setForm({ ...form, notes })} maxlength="500" minRows=${2} placeholder="Всегда в красном ошейнике" />
      ${state.error ? html`<${ErrorNotice} error=${state.error} />` : null}
      <div class="row">
        <${Button} type="submit" busy=${state.busy} disabled=${!changed || !form.name.trim()}>Сохранить<//>
        <${Button} icon="trash" onClick=${remove}>Удалить<//>
      </div>
    </form>
  <//>`;
}

const KIND_OPTIONS = CHARACTER_KINDS.map(({ id }) => ({ id, label: { person: 'Человек', pet: 'Питомец', object: 'Вещь', brand: 'Логотип' }[id], icon: kindIcon(id) }));
const TIPS = {
  person: 'Лицо крупно и при хорошем свете, лучше с разных сторон.',
  pet: 'Мордочка крупно и питомец целиком.',
  object: 'Вещь целиком с разных сторон, на простом фоне.',
  brand: 'Логотип ровно и без искажений.',
};
const NAMES = { person: 'Анна', pet: 'Боня', object: 'Синяя кружка', brand: 'Кофейня «Утро»' };

/** A new character. Opened from any screen. */
export function CharacterForm({ assetIds, onClose }) {
  const [ids, setIds] = useState(assetIds.slice(0, LIMITS.characterPhotosMax));
  const [form, setForm] = useState({ kind: 'person', name: '', notes: '', consent: false });
  const [state, setLocal] = useState({ busy: false, error: null });
  const [key] = useState(() => `character:${Date.now()}`);
  const isSimple = useIsSimple();
  const set = (patch) => setForm({ ...form, ...patch });
  const isPerson = form.kind === 'person';
  const ready = ids.length > 0 && form.name.trim() && (!isPerson || form.consent);
  const submit = async (event) => {
    event.preventDefault();
    setLocal({ busy: true, error: null });
    try {
      if (!getState().characters) await loadCharacters();
      const { character } = await api.createCharacter({ name: form.name.trim(), kind: form.kind, notes: form.notes.trim(), assetIds: ids, consent: isPerson && form.consent });
      put(character);
      onClose();
      go('/teach/characters');
    } catch (error) {
      setLocal({ busy: false, error });
    }
  };
  if (isSimple) return html`<${Dialog} size="s" title="Новый герой" onClose=${onClose}><${KeyNotice} onLeave=${onClose}>Чтобы узнавать героев на фото, ассистенту нужен ключ Gemini.<//><//>`;
  return html`<${Dialog} title="Новый герой" onClose=${onClose}>
    <form class="stack" onSubmit=${submit}>
      <${Segmented} stacked label="Кто это" options=${KIND_OPTIONS} value=${form.kind} onChange=${(kind) => set({ kind })} />
      <${FilesField} label="Фото" hint=${TIPS[form.kind]} ids=${ids} max=${LIMITS.characterPhotosMax} uploadsKey=${key} change=${setIds} />
      <${TextField} label=${isPerson || form.kind === 'pet' ? 'Имя' : 'Название'} value=${form.name} onInput=${(name) => set({ name })} maxlength="60" placeholder=${NAMES[form.kind]} />
      <${TextField} label="Что важно сохранить, если есть" value=${form.notes} onInput=${(notes) => set({ notes })} maxlength="500" placeholder=${isPerson ? 'Веснушки и родинка на щеке' : 'Надпись и форма'} />
      ${isPerson ? html`<${Checkbox} checked=${form.consent} onChange=${(consent) => set({ consent })}>Человек на фото взрослый и согласен, что его изображение будут использовать<//>` : null}
      ${state.error ? html`<${ErrorNotice} error=${state.error} />` : null}
      <${Button} type="submit" kind="primary" wide busy=${state.busy} disabled=${!ready}>Добавить героя<//>
    </form>
  <//>`;
}
