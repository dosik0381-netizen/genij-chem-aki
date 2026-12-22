/** Pieces shared by the three studio forms. */
import { useState } from '../../vendor/preact-hooks.js';
import { LIMITS } from '../../shared/options.js';
import { estimateJobUsd } from '../../shared/pricing.js';
import * as api from '../api.js';
import { confirmJob, startJob } from '../actions.js';
import { useFree, useSmartBrain } from '../engine.js';
import { html } from '../html.js';
import { getState, useStore } from '../store.js';
import { aboutUsd, usd } from '../text.js';
import { Button, ErrorNotice, Switch, TextArea } from '../ui/basics.js';
import { ask } from '../ui/dialog.js';
import { useNames } from '../ui/pickers.js';

const EXTRA_PHOTOS = 3; // so many pictures of a style or a character go into one request

/** Description with help from the assistant. */
export function PromptField({ kind, form, patch, label = 'Описание', placeholder, hint, optional = false }) {
  const [better, setBetter] = useState({ busy: false, error: null, result: null });
  const smart = useSmartBrain();
  const text = form.prompt.trim();
  const improve = async () => {
    setBetter({ busy: true, error: null, result: null });
    try {
      const result = await api.enhance({ text, kind, styleId: form.styleId, characterIds: form.characterIds });
      setBetter({ busy: false, error: null, result });
    } catch (error) {
      setBetter({ busy: false, error, result: null });
    }
  };
  // An improved description must not be improved once more at the start.
  const accept = () => {
    patch({ prompt: better.result.prompt, enhance: false });
    setBetter({ busy: false, error: null, result: null });
  };
  return html`<div class="stack stack--s">
    <${TextArea}
      label=${optional ? `${label}, если хотите` : label}
      hint=${hint}
      value=${form.prompt}
      onInput=${(prompt) => patch({ prompt })}
      placeholder=${placeholder}
      maxlength=${LIMITS.promptMaxChars}
      minRows=${3}
    />
    ${smart ? html`    ${better.result
      ? html`<div class="better" role="status">
          <p>${better.result.note}</p>
          <p class="better__text wrap-anywhere" lang="en">${better.result.prompt}</p>
          <div class="better__actions">
            <${Button} size="s" kind="primary" onClick=${accept}>Взять этот текст<//>
            <${Button} size="s" onClick=${() => setBetter({ busy: false, error: null, result: null })}>Оставить свой<//>
          </div>
        </div>`
      : html`<div><${Button} size="s" icon="improve" busy=${better.busy} disabled=${!text} onClick=${improve}>Улучшить описание<//></div>`}
    ${better.error ? html`<${ErrorNotice} error=${better.error} onRetry=${improve} />` : null}
    <${Switch}
      label="Улучшать автоматически"
      hint="Перед запуском ассистент добавит свет, ракурс и детали"
      checked=${form.enhance}
      onChange=${(enhance) => patch({ enhance })}
    />` : null}
  </div>`;
}

/** Pictures of the chosen style and characters are sent to the model too and add a little to the price. */
export function useExtraPhotos({ styleId, characterIds }) {
  const { style, characters } = useNames({ styleId, characterIds });
  return [style, ...characters].reduce((sum, item) => sum + Math.min(EXTRA_PHOTOS, item?.assetIds?.length ?? 0), 0);
}

/**
 * The main button with the price, and what is left for today.
 * @param {{label:string, note?:string, request:object|null, inputCount:number, problem?:string|null, durationS?:number, onStarted:() => void}} props
 *   problem = what is still missing; durationS = length of the source for a video edit
 */
export function RunBar({ label, note, request, inputCount, problem, durationS, onStarted }) {
  const free = useFree();
  const today = useStore((s) => s.today);
  const isOwner = useStore((s) => s.user?.role === 'owner');
  const [state, setState] = useState({ busy: false, error: null, asked: false });
  const estimate = estimateJobUsd({ type: request.type, params: { ...request.params, ...(durationS ? { durationS } : {}) }, inputCount, engine: free ? 'free' : 'gemini' });
  const poor = !free && today && estimate > today.leftUsd;

  const run = async () => {
    if (problem) return setState({ busy: false, error: null, asked: true });
    const limit = getState().boot?.confirmAboveUsd ?? Infinity;
    const expensive = !free && estimate > limit;
    if (expensive && !(await ask({ title: `Запустить за ${usd(estimate)}?`, text: `Это дороже ${usd(limit)}, поэтому нужно ваше согласие. Цена примерная, деньги спишет Google.`, confirm: 'Запустить' }))) return undefined;
    setState({ busy: true, error: null, asked: false });
    try {
      const job = await startJob(request);
      // The question above was the confirmation.
      if (expensive && job.status === 'awaiting_confirm') await confirmJob(job);
      setState({ busy: false, error: null, asked: false });
      return onStarted();
    } catch (error) {
      return setState({ busy: false, error, asked: false });
    }
  };

  return html`<div class="run">
    ${state.error ? html`<${ErrorNotice} error=${state.error} />` : null}
    ${state.asked && problem ? html`<p class="run__problem" role="alert">${problem}</p>` : null}
    <${Button} kind="primary" wide busy=${state.busy} disabled=${poor} onClick=${run}>
      ${free ? label : html`${label}, <span class="numbers">${aboutUsd(estimate)}</span>`}
    <//>
    ${note ? html`<p class="run__left">${note}</p>` : null}
    ${poor
      ? html`<p class="run__left run__left--poor numbers">
          Не хватит дневного лимита: осталось ${usd(today.leftUsd)} из ${usd(today.limitUsd)}
          ${isOwner ? html` <a href="#/settings/limits">Изменить лимит</a>` : null}
        </p>`
      : null}
  </div>`;
}

export const reference = (assetId) => ({ assetId, role: 'reference' });
