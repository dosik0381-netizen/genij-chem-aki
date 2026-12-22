import { useState } from '../../vendor/preact-hooks.js';
import { LIMITS } from '../../shared/options.js';
import * as api from '../api.js';
import { attempt } from '../actions.js';
import { loadStyles, useAssets, useLoad } from '../data.js';
import { isLocal } from '../engine.js';
import { html } from '../html.js';
import { patchDraft } from '../drafts.js';
import { focusComposer } from '../job/places.js';
import { go } from '../router.js';
import { getState, setState, useStore } from '../store.js';
import { openStudio } from '../studio-form.js';
import { Button, CopyButton, ErrorNotice, Group, Loading, Notice, Segmented, Spinner, TextArea, TextField } from '../ui/basics.js';
import { Dialog, ask } from '../ui/dialog.js';
import { FileTile, FilesField } from '../ui/files.js';
import { Icon } from '../ui/icons.js';
import { StyleCover } from '../ui/pickers.js';
import { KeyNotice, useIsSimple } from './needs-key.js';

const put = (style) =>
  setState((s) => {
    const styles = s.styles ?? [];
    const known = styles.some((item) => item.id === style.id);
    return { styles: known ? styles.map((item) => (item.id === style.id ? { ...item, ...style } : item)) : [...styles, style] };
  });

export function StylesSection() {
  const { error, reload } = useLoad(loadStyles);
  const styles = useStore((s) => s.styles);
  const [openId, setOpenId] = useState(null);
  const isSimple = useIsSimple();
  const own = (styles ?? []).filter((style) => !style.builtin);
  const builtin = (styles ?? []).filter((style) => style.builtin);
  const open = styles?.find((style) => style.id === openId);
  const tile = (style) => html`<button key=${style.id} type="button" class="look" onClick=${() => setOpenId(style.id)}>
    <span class="look__picture">${style.status === 'learning' ? html`<span class="look__wait"><${Spinner} /></span>` : html`<${StyleCover} style=${style} />`}</span>
    <span class="look__name">${style.name || 'Новый стиль'}</span>
    ${style.status === 'learning' ? html`<span class="look__note">изучаю примеры</span>` : null}
    ${style.status === 'failed' ? html`<span class="look__note look__note--bad">не получилось</span>` : null}
  </button>`;
  return html`
    <p class="lead">Выбранный стиль задаёт свет, цвета и характер картинки или видео.</p>
    <h2 class="panel__title">Мои стили</h2>
    ${styles ? null : error ? html`<${ErrorNotice} error=${error} onRetry=${reload} />` : html`<${Loading} />`}
    ${styles
      ? html`<div class="looks">
          <button type="button" class="look look--new" onClick=${() => setState({ modal: { kind: 'style', assetIds: [] } })}>
            <span class="look__picture"><${Icon} name="plus" size=${28} /></span>
            <span class="look__name">${isSimple ? 'Описать свой стиль' : 'Обучить стилю'}</span>
          </button>
          ${own.map(tile)}
        </div>`
      : null}
    ${own.length === 0 && styles ? html`<p class="muted">${isSimple ? 'Опишите стиль словами, и его можно будет выбирать для новых работ.' : 'Покажите от одного до восьми примеров, и ассистент научится делать похоже.'}</p>` : null}
    ${isSimple ? html`<${KeyNotice}>Учиться стилю по картинкам ассистент сможет с ключом Gemini.<//>` : null}
    ${builtin.length ? html`<h2 class="panel__title">Готовые стили</h2><div class="looks">${builtin.map(tile)}</div>` : null}
    ${open ? html`<${StyleView} style=${open} onClose=${() => setOpenId(null)} />` : null}
  `;
}

/** One style: what it does, how to use it, and changes for own ones. */
function StyleView({ style, onClose }) {
  const [editing, setEditing] = useState(false);
  const examples = useAssets(style.assetIds ?? []);
  const media = style.kind === 'video' ? 'video' : 'photo';
  const inChat = () => {
    onClose();
    patchDraft(null, { styleId: style.id });
    go('/chat');
    focusComposer();
  };
  const inStudio = () => {
    onClose();
    openStudio(media, { styleId: style.id });
  };
  const remove = async () => {
    if (!(await ask({ title: `Удалить стиль «${style.name}»?`, text: 'Фото и видео, сделанные в нём, останутся.', confirm: 'Удалить', danger: true }))) return;
    const ok = await attempt(async () => {
      await api.deleteStyle(style.id);
      setState((s) => ({ styles: s.styles.filter((item) => item.id !== style.id) }));
      return true;
    });
    if (ok) onClose();
  };
  if (editing) return html`<${StyleEdit} style=${style} onClose=${() => setEditing(false)} />`;
  const ready = style.status !== 'learning' && style.status !== 'failed';
  return html`<${Dialog}
    title=${style.name || 'Новый стиль'}
    onClose=${onClose}
    footer=${ready ? html`<${Button} icon="chat" onClick=${inChat}>В чате<//><${Button} kind="primary" icon="studio" onClick=${inStudio}>Попробовать<//>` : null}
  >
    ${ready ? html`<div class="style-cover"><${StyleCover} style=${style} /></div>` : null}
    ${style.status === 'learning' ? html`<${Notice} title="Изучаю примеры">Обычно это занимает меньше минуты. Окно можно закрыть.<//>` : null}
    ${style.status === 'failed' ? html`<${ErrorNotice} error=${style.error ?? { message: 'Не получилось изучить примеры.' }} />` : null}
    ${style.description ? html`<p>${style.description}</p>` : null}
    ${examples.length ? html`<${Group} label="Примеры"><div class="files">${examples.map((asset) => html`<${FileTile} key=${asset.id} asset=${asset} siblings=${examples} />`)}</div><//>` : null}
    ${style.prompt && !style.builtin
      ? html`<section class="words">
          <div class="words__top"><h3 class="words__title">Что получает модель</h3><${CopyButton} text=${style.prompt} kind="quiet" /></div>
          <p class="words__text wrap-anywhere">${style.prompt}</p>
        </section>`
      : null}
    ${style.builtin
      ? null
      : html`<div class="row">
          ${ready ? html`<${Button} size="s" icon="edit" onClick=${() => setEditing(true)}>Изменить<//>` : null}
          <${Button} size="s" icon="trash" onClick=${remove}>Удалить<//>
        </div>`}
  <//>`;
}

function StyleEdit({ style, onClose }) {
  const [form, setForm] = useState({ name: style.name, description: style.description, prompt: style.prompt });
  const [state, setLocal] = useState({ busy: false, error: null });
  const set = (key) => (value) => setForm({ ...form, [key]: value });
  const save = async (event) => {
    event.preventDefault();
    setLocal({ busy: true, error: null });
    try {
      put((await api.patchStyle(style.id, form)).style);
      onClose();
    } catch (error) {
      setLocal({ busy: false, error });
    }
  };
  return html`<${Dialog} title="Изменить стиль" onClose=${onClose}>
    <form class="stack" onSubmit=${save}>
      <${TextField} label="Название" value=${form.name} onInput=${set('name')} maxlength="60" />
      <${TextArea} label="Коротко о стиле" value=${form.description} onInput=${set('description')} maxlength="300" minRows=${2} />
      <${TextArea} label="Что получает модель" hint="Свет, цвета, материалы, камера. По-английски модель понимает точнее." value=${form.prompt} onInput=${set('prompt')} maxlength=${LIMITS.promptMaxChars} minRows=${5} />
      ${state.error ? html`<${ErrorNotice} error=${state.error} />` : null}
      <${Button} type="submit" kind="primary" wide busy=${state.busy} disabled=${!form.name.trim() || form.prompt.trim().length < 3}>Сохранить<//>
    </form>
  <//>`;
}

const WAYS = [
  { id: 'examples', label: 'По примерам' },
  { id: 'words', label: 'Своими словами' },
];

/** A new style: from pictures or from a description. Opened from any screen. */
export function StyleForm({ assetIds, onClose }) {
  const isSimple = useIsSimple();
  const [way, setWay] = useState(isSimple && (isLocal() || assetIds.length === 0) ? 'words' : 'examples');
  const [ids, setIds] = useState(assetIds);
  const [form, setForm] = useState({ name: '', notes: '', prompt: '' });
  const [state, setLocal] = useState({ busy: false, error: null });
  const [key] = useState(() => `style:${Date.now()}`);
  const set = (field) => (value) => setForm({ ...form, [field]: value });
  const byWords = way === 'words';
  const ready = byWords ? form.name.trim() && form.prompt.trim().length >= 3 : ids.length > 0;
  const locked = isSimple && !byWords;

  const submit = async (event) => {
    event.preventDefault();
    setLocal({ busy: true, error: null });
    try {
      if (!getState().styles) await loadStyles();
      const { style } = byWords
        ? await api.createStyle({ name: form.name.trim(), prompt: form.prompt.trim(), description: '', kind: 'both', assetIds: [] })
        : await api.learnStyle({ name: form.name.trim(), notes: form.notes.trim(), assetIds: ids });
      put(style);
      onClose();
      go('/teach/styles');
    } catch (error) {
      setLocal({ busy: false, error });
    }
  };
  return html`<${Dialog} title=${isSimple ? 'Свой стиль' : 'Обучить стилю'} onClose=${onClose}>
    <form class="stack" onSubmit=${submit}>
      ${isLocal() ? null : html`<${Segmented} label="Как описать стиль" options=${WAYS} value=${way} onChange=${setWay} />`}
      ${byWords
        ? html`<${TextArea} label="Каким должен быть результат" value=${form.prompt} onInput=${set('prompt')} maxlength=${LIMITS.promptMaxChars} minRows=${4} placeholder="Приглушённые пастельные цвета, утренний туман, крупное зерно, спокойное настроение" />`
        : locked
          ? html`<${KeyNotice} onLeave=${onClose}>Чтобы смотреть на примеры, ассистенту нужен ключ Gemini. Без него стиль можно описать словами.<//>`
          : html`<p class="muted">Ассистент посмотрит на примеры и опишет для себя их свет, цвета и манеру. Лучше всего работают 4–8 похожих картинок.</p>
            <${FilesField} label="Примеры" ids=${ids} max=${LIMITS.stylePhotosMax} uploadsKey=${key} change=${setIds} />`}
      ${locked ? null : html`<${TextField} label=${byWords ? 'Название' : 'Название, если хотите'} value=${form.name} onInput=${set('name')} maxlength="60" placeholder="Утренняя кухня" />`}
      ${byWords || locked ? null : html`<${TextField} label="На что обратить внимание, если важно" value=${form.notes} onInput=${set('notes')} maxlength="500" placeholder="На цвета и фон, а не на сами предметы" />`}
      ${state.error ? html`<${ErrorNotice} error=${state.error} />` : null}
      ${locked ? null : html`<${Button} type="submit" kind="primary" wide busy=${state.busy} disabled=${!ready}>${byWords ? 'Сохранить стиль' : 'Обучить'}<//>`}
    </form>
  <//>`;
}
