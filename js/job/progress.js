import { useEffect, useReducer } from '../../vendor/preact-hooks.js';
import { cancelJob } from '../actions.js';
import { useAsset } from '../data.js';
import { isLocal } from '../engine.js';
import { html } from '../html.js';
import { getState, useStore } from '../store.js';
import { clock } from '../text.js';
import { Button } from '../ui/basics.js';
import { FocusFrame } from '../ui/frame.js';
import { ratioOf } from '../ui/picture.js';
import { expectedRatio, jobName, stageLabel, usualTime } from './words.js';

/** The place where the result will appear, while it is being made. */
export function JobProgress({ job }) {
  const source = job.inputs.find((input) => input.role === 'source' || input.role === 'first_frame');
  // A story shows its latest finished picture while the next one is on its way.
  const { asset } = useAsset(source?.assetId ?? job.story?.scenes.findLast(({ madeId }) => madeId)?.madeId);
  const ratio = expectedRatio(job, asset ? ratioOf(asset) : null);
  const usual = usualTime(job, getState().jobs);
  return html`<div class="progress">
    <div class="progress__frame" style=${{ '--ratio': ratio }}>
      ${asset?.thumbUrl ? html`<img class="progress__source" src=${asset.thumbUrl} alt="" />` : null}
      <${FocusFrame} mode="hunt" />
      <div class="progress__text">
        <p class="progress__stage numbers" role="status">${stageLabel(job)}</p>
        <p class="small muted">
          ${job.status === 'running' ? html`<${Elapsed} since=${job.startedAt ?? job.createdAt} />, ` : `${jobName(job)}, `}${usual}
        </p>
        ${isLocal() ? html`<p class="small muted">Не закрывайте страницу</p>` : null}
      </div>
    </div>
    <${Button} kind="quiet" size="s" icon="stop" onClick=${() => cancelJob(job)}>Остановить<//>
  </div>`;
}

function Elapsed({ since }) {
  const skew = useStore((s) => s.clockSkew);
  const [, tick] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  return html`<span class="numbers">${clock(Date.now() + skew - since)}</span>`;
}
