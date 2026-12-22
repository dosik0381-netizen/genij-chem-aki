import { useRef } from '../../vendor/preact-hooks.js';
import { FREE } from '../../shared/options.js';
import { cancelJob, confirmJob, retryJob } from '../actions.js';
import { useFree } from '../engine.js';
import { html } from '../html.js';
import { useStore } from '../store.js';
import { aboutUsd, usd } from '../text.js';
import { Button, ErrorNotice } from '../ui/basics.js';
import { reuseSettings } from './places.js';
import { JobProgress } from './progress.js';
import { JobResult } from './result.js';
import { isActive, isVideoJob, jobName, jobSettings } from './words.js';

/** One generation in any state. Used in chats and in the studio. */
export function JobCard({ job, place }) {
  const seenActive = useRef(false);
  const free = useFree();
  if (isActive(job)) seenActive.current = true;
  if (job.status === 'awaiting_confirm') return html`<${Question} job=${job} />`;
  if (isActive(job)) return html`<${JobProgress} job=${job} />`;
  if (job.status === 'succeeded') return html`<${JobResult} job=${job} place=${place} fresh=${seenActive.current} />`;
  if (job.status === 'failed') {
    return html`<${ErrorNotice} error=${job.error ?? { message: 'Не получилось. Попробуйте ещё раз.' }} onRetry=${() => retryJob(job)}>
      ${(place.kind === 'chat' && !job.story) || (free && !FREE.jobTypes.includes(job.type)) ? null : html`<${Button} size="s" icon="edit" onClick=${() => reuseSettings(job)}>Изменить запрос<//>`}
    <//>`;
  }
  return html`<div class="stopped">
    <p>${job.story ? 'История остановлена' : isVideoJob(job) ? 'Видео остановлено' : 'Остановлено'}</p>
    <${Button} size="s" icon="retry" onClick=${() => retryJob(job)}>Запустить снова<//>
  </div>`;
}

/** Expensive work starts only after a clear yes. */
function Question({ job }) {
  const above = useStore((s) => s.boot?.confirmAboveUsd);
  return html`<section class="question" aria-label="Нужно подтверждение">
    <div class="question__top">
      <h3 class="question__title">${jobName(job)}</h3>
      <p class="question__price numbers">${aboutUsd(job.estimateUsd)}</p>
    </div>
    <p class="small muted">${jobSettings(job).join(', ')}</p>
    ${job.prompt ? html`<p class="question__text wrap-anywhere">${job.prompt}</p>` : null}
    <p class="small muted">${above > 0 ? `Это дороже ${usd(above)}, поэтому сначала нужно ваше согласие.` : 'Перед каждым запуском нужно ваше согласие.'}</p>
    <div class="question__actions">
      <${Button} kind="primary" onClick=${() => confirmJob(job)}>Запустить<//>
      <${Button} onClick=${() => cancelJob(job)}>Отменить<//>
    </div>
  </section>`;
}
