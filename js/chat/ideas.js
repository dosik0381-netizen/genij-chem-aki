import { useState } from '../../vendor/preact-hooks.js';
import { loadIdeas, useLoad } from '../data.js';
import { getDraft, patchDraft } from '../drafts.js';
import { useFree } from '../engine.js';
import { html } from '../html.js';
import { useStore } from '../store.js';
import { Button } from '../ui/basics.js';
import { Dialog } from '../ui/dialog.js';
import { FilesField } from '../ui/files.js';
import { Icon } from '../ui/icons.js';

const FIRST = 6;

/** Starters for an empty chat. An idea fills the message box; the person sends it. */
export function Ideas({ onReady }) {
  useLoad(loadIdeas);
  const free = useFree();
  // Changing a finished photo needs the paid mode.
  const ideas = useStore((s) => s.ideas)?.filter((idea) => !free || idea.mode === 'video' || !idea.needsPhoto);
  const [all, setAll] = useState(false);
  const [asking, setAsking] = useState(null);
  if (!ideas?.length) return null;

  const use = (idea, assetIds = []) => {
    patchDraft(null, { text: idea.text, mode: idea.mode, params: { ...idea.params }, assetIds: [...new Set([...getDraft(null).assetIds, ...assetIds])] });
    onReady();
  };
  const choose = (idea) => (idea.needsPhoto && getDraft(null).assetIds.length === 0 ? setAsking(idea) : use(idea));

  return html`<section class="ideas" aria-labelledby="ideas-title">
    <h2 class="ideas__title" id="ideas-title">С чего начать</h2>
    <ul>
      ${ideas.slice(0, all ? ideas.length : FIRST).map(
        (idea) => html`<li key=${idea.id}>
          <button type="button" class="idea" onClick=${() => choose(idea)}>
            <${Icon} name=${idea.needsPhoto ? 'example' : idea.mode} size=${22} />
            <span class="idea__text">
              <span class="idea__title">${idea.title}</span>
              <span class="idea__hint">${kind(idea, free)}</span>
            </span>
            <${Icon} name="chevron-right" size=${18} />
          </button>
        </li>`,
      )}
    </ul>
    ${ideas.length > FIRST && !all ? html`<${Button} kind="quiet" icon="chevron-down" onClick=${() => setAll(true)}>Ещё идеи<//>` : null}
    ${asking ? html`<${PhotoFirst} idea=${asking} onClose=${() => setAsking(null)} onDone=${(ids) => (setAsking(null), use(asking, ids))} />` : null}
  </section>`;
}

function kind({ mode, needsPhoto }, free) {
  if (free && mode === 'video') return needsPhoto ? 'Движение из вашего фото' : 'Движение из фото';
  if (mode === 'video') return needsPhoto ? 'Видео из вашего фото' : 'Видео';
  return needsPhoto ? 'Из вашего фото' : 'Фото';
}

function PhotoFirst({ idea, onDone, onClose }) {
  const [ids, setIds] = useState([]);
  const [key] = useState(() => `idea:${Date.now()}`);
  return html`<${Dialog}
    title=${idea.title}
    size="s"
    onClose=${onClose}
    footer=${html`<${Button} kind="primary" wide disabled=${ids.length === 0} onClick=${() => onDone(ids)}>Продолжить<//>`}
  >
    <p>Для этой идеи нужно ваше фото. Описание можно будет поправить перед отправкой.</p>
    <${FilesField} label="Фото" ids=${ids} max=${4} uploadsKey=${key} change=${setIds} addLabel="Добавить фото" />
  <//>`;
}
