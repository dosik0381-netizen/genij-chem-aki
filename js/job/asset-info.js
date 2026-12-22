import { useEffect, useState } from '../../vendor/preact-hooks.js';
import { patchAsset } from '../actions.js';
import { loadJob } from '../data.js';
import { html } from '../html.js';
import { useStore } from '../store.js';
import { clock, dimensions, fileSize, fullDate, usd } from '../text.js';
import { Button, CopyButton, TextField } from '../ui/basics.js';
import { Dialog } from '../ui/dialog.js';
import { jobName, jobSettings } from './words.js';

/** The job that made the file; loaded when nobody has done it yet. */
export function useJobOf(asset) {
  const job = useStore((s) => s.jobs[asset?.jobId]);
  useEffect(() => {
    if (asset?.jobId && !job) loadJob(asset.jobId).catch(() => {});
  }, [asset?.jobId]);
  return job;
}

/** What the file is, how it was made and what it cost. */
export function AssetInfo({ asset, onClose }) {
  const [title, setTitle] = useState(asset.title);
  const rename = (event) => {
    event.preventDefault();
    patchAsset(asset, { title: title.trim() });
  };
  return html`<${Dialog} title="Подробности" onClose=${onClose}>
    <form class="inline-form" onSubmit=${rename}>
      <${TextField} label="Название" value=${title} onInput=${setTitle} maxlength="120" placeholder="Без названия" />
      <${Button} type="submit" disabled=${title.trim() === asset.title}>Сохранить<//>
    </form>
    <${AssetFacts} asset=${asset} />
  <//>`;
}

export function AssetFacts({ asset }) {
  const job = useJobOf(asset);
  const style = useStore((s) => s.styles?.find((item) => item.id === job?.styleId));
  const facts = [
    ['Что это', job ? jobName(job) : asset.origin === 'upload' ? 'Загружено вами' : asset.kind === 'video' ? 'Видео' : 'Фото'],
    ['Настройки', job && jobSettings(job).join(', ')],
    ['Стиль', style?.name],
    ['Размер', [dimensions(asset.width, asset.height), fileSize(asset.bytes)].filter(Boolean).join(', ')],
    ['Длина', asset.duration && clock(asset.duration * 1000)],
    ['Когда', fullDate(asset.createdAt)],
    ['Модель', asset.model],
    ['Цена', asset.costUsd > 0 && usd(asset.costUsd)],
  ].filter(([, value]) => value);
  return html`
    ${asset.prompt ? html`<${Words} title="Описание" text=${asset.prompt} />` : null}
    ${asset.promptFinal && asset.promptFinal !== asset.prompt ? html`<${Words} title="Что получила модель" text=${asset.promptFinal} />` : null}
    <dl class="facts">
      ${facts.map(([name, value]) => html`<div key=${name} class="facts__row"><dt>${name}</dt><dd class="wrap-anywhere numbers">${value}</dd></div>`)}
    </dl>
  `;
}

function Words({ title, text }) {
  return html`<section class="words">
    <div class="words__top"><h3 class="words__title">${title}</h3><${CopyButton} text=${text} kind="quiet" /></div>
    <p class="words__text wrap-anywhere">${text}</p>
  </section>`;
}
