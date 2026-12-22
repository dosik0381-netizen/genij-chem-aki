import { useState } from '../../vendor/preact-hooks.js';
import { loadStudioJobs, useLoad } from '../data.js';
import { useFree } from '../engine.js';
import { html } from '../html.js';
import { JobCard } from '../job/card.js';
import { jobName, jobSettings } from '../job/words.js';
import { useStore } from '../store.js';
import { when } from '../text.js';
import { Button, Empty, ErrorNotice, Loading } from '../ui/basics.js';

const STEP = 12;
const PLACE = { kind: 'studio' };

/** Everything that was started outside of chats, newest first. */
export function StudioResults() {
  const { loading, error, reload } = useLoad(loadStudioJobs);
  const ids = useStore((s) => s.studioJobs);
  const jobs = useStore((s) => s.jobs);
  const free = useFree();
  const [limit, setLimit] = useState(STEP);
  const items = (ids ?? []).map((id) => jobs[id]).filter(Boolean);

  if (!ids) return error ? html`<${ErrorNotice} error=${error} onRetry=${reload} />` : loading ? html`<${Loading} />` : null;
  if (items.length === 0) return html`<${Empty} title="Здесь появятся результаты">Заполните форму и нажмите ${free ? 'зелёную кнопку' : 'кнопку с ценой'}. Готовые фото и видео останутся в галерее.<//>`;
  return html`<ol class="entries">
      ${items.slice(0, limit).map((job) => html`<${Entry} key=${job.id} job=${job} />`)}
    </ol>
    ${items.length > limit ? html`<${Button} wide onClick=${() => setLimit(limit + STEP)}>Показать раньше<//>` : null}`;
}

function Entry({ job }) {
  const words = job.prompt === jobName(job) ? '' : job.prompt || job.title;
  return html`<li class="entry">
    <header class="entry__head">
      <h3 class="entry__title">${jobName(job)}</h3>
      <p class="small muted numbers">${[...jobSettings(job), when(job.createdAt)].join(', ')}</p>
    </header>
    ${words && job.status !== 'awaiting_confirm' ? html`<p class="entry__words wrap-anywhere" title=${words}>${words}</p>` : null}
    <${JobCard} job=${job} place=${PLACE} />
  </li>`;
}
