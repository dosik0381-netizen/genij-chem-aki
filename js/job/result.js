import { useRef, useState } from '../../vendor/preact-hooks.js';
import { cx, html } from '../html.js';
import { setState, useStore } from '../store.js';
import { FocusFrame } from '../ui/frame.js';
import { Icon } from '../ui/icons.js';
import { Clip, Gone, Picture, Thumb, ratioOf } from '../ui/picture.js';
import { AssetActions } from './asset-actions.js';
import { isVideoJob } from './words.js';

/**
 * What a job has made, with everything that can be done next.
 * @param {{job:object, place:object, fresh?:boolean}} props fresh = it has finished before the person's eyes
 */
export function JobResult({ job, place, fresh = false }) {
  const stored = useStore((s) => s.assets);
  const gone = useStore((s) => s.gone);
  const [chosen, setChosen] = useState(0);
  const player = useRef(null);

  const assets = job.assets.map((asset) => stored[asset.id] ?? asset);
  const left = assets.filter((asset) => !gone[asset.id]);
  if (left.length === 0) return html`<div class="result result--gone"><${Gone} kind=${isVideoJob(job) ? 'video' : 'image'}>${isVideoJob(job) ? 'Видео удалено' : 'Фото удалено'}<//></div>`;

  const current = gone[assets[chosen]?.id] ? left[0] : (assets[chosen] ?? left[0]);
  const open = (asset) => setState({ viewer: { ids: left.map(({ id }) => id), id: asset.id, place } });
  const shape = { '--ratio': ratioOf(current) };

  if (current.kind === 'video') {
    return html`<div class="result" style=${shape}>
      <div class="result__one"><${Clip} asset=${current} playerRef=${player} />${fresh ? html`<${FocusFrame} mode="lock" />` : null}</div>
      <${AssetActions} asset=${current} job=${job} place=${place} playerRef=${player} />
    </div>`;
  }

  if (assets.length === 1) {
    return html`<div class="result" style=${shape}>
      <button type="button" class="result__one" aria-label="Открыть фото на весь экран" onClick=${() => open(current)}>
        <${Picture} asset=${current} />${fresh ? html`<${FocusFrame} mode="lock" />` : null}
      </button>
      <${AssetActions} asset=${current} job=${job} place=${place} />
    </div>`;
  }

  return html`<div class="result" style=${{ ...shape, '--rows': Math.ceil(assets.length / 2) }}>
    <div class=${cx('result__grid', `result__grid--${assets.length}`, ratioOf(current) > 2 && 'result__grid--wide')} role="group" aria-label="Варианты">
      ${assets.map((asset, i) =>
        gone[asset.id]
          ? html`<span key=${asset.id} class="result__cell"><${Gone} /></span>`
          : html`<span key=${asset.id} class="result__cell">
              <button
                type="button"
                class="result__pick"
                aria-label=${`Вариант ${i + 1}`}
                aria-pressed=${asset === current}
                onClick=${() => (asset === current ? open(asset) : setChosen(i))}
              >
                <${Thumb} asset=${asset} eager />
                ${asset === current ? html`<${FocusFrame} />` : fresh ? html`<${FocusFrame} mode="lock" />` : null}
              </button>
              ${asset === current
                ? html`<button type="button" class="result__open" aria-label="Открыть на весь экран" title="Открыть на весь экран" onClick=${() => open(asset)}><${Icon} name="enlarge" size=${18} /></button>`
                : null}
            </span>`,
      )}
    </div>
    <${AssetActions} key=${current.id} asset=${current} job=${job} place=${place} />
  </div>`;
}
