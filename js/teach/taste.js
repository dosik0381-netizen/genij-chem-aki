import { useState } from '../../vendor/preact-hooks.js';
import * as api from '../api.js';
import { attempt } from '../actions.js';
import { loadMemories, useLoad } from '../data.js';
import { html } from '../html.js';
import { useStore } from '../store.js';
import { count } from '../text.js';
import { Button, Empty, ErrorNotice, Loading } from '../ui/basics.js';
import { Icon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';
import { MemoryRow } from './memory.js';
import { KeyNotice, useIsSimple } from './needs-key.js';

const EVERY = 5; // conclusions are renewed after so many new ratings

export function TasteSection() {
  const { error, reload } = useLoad(loadMemories);
  const memories = useStore((s) => s.memories);
  const ratings = useStore((s) => s.ratings);
  const [busy, setBusy] = useState(false);
  const isSimple = useIsSimple();
  const learned = (memories ?? []).filter((memory) => memory.source === 'ratings');
  const learn = async () => {
    setBusy(true);
    await attempt(async () => {
      await api.learnFromRatings();
      toast({ text: 'Изучаю ваши оценки. Выводы скоро появятся здесь.' });
    });
    setBusy(false);
  };
  if (!memories || !ratings) return error ? html`<${ErrorNotice} error=${error} onRetry=${reload} />` : html`<${Loading} />`;
  const left = EVERY - ratings.sinceLastLearn;
  return html`
    <p class="lead">По вашим оценкам ассистент понимает, что вам нравится, и делает следующие работы ближе к этому.</p>
    <section class="panel">
      <div class="taste">
        <span class="taste__marks" aria-hidden="true"><${Icon} name="like" /><${Icon} name="dislike" /></span>
        <p class="taste__count"><strong class="numbers">${count(ratings.total, 'оценка', 'оценки', 'оценок')}</strong>
          <span class="muted">${
            ratings.total === 0
              ? 'Ставьте оценки под готовыми фото и видео.'
              : isSimple
                ? 'Они сохранены и пригодятся, когда появится ключ.'
                : left > 0
                ? `Новые выводы появятся сами ещё через ${count(left, 'оценку', 'оценки', 'оценок')}.`
                : 'Есть новые оценки, которые ещё не изучены.'
          }</span>
        </p>
      </div>
      ${isSimple
        ? html`<${KeyNotice}>Делать выводы из оценок ассистент сможет с ключом Gemini.<//>`
        : html`<div><${Button} icon="retry" busy=${busy} disabled=${ratings.total === 0} onClick=${learn}>Обновить выводы<//></div>`}
    </section>
    <h2 class="panel__title">Что ассистент понял</h2>
    ${learned.length
      ? html`<ul class="memories">${learned.map((memory) => html`<${MemoryRow} key=${memory.id} memory=${memory} />`)}</ul>
          <p class="small muted">Если вывод неверный, выключите его, исправьте или удалите.</p>`
      : isSimple
        ? html`<p class="muted">Выводов пока нет.</p>`
        : html`<${Empty} small title="Выводов пока нет">Чтобы сделать первые, нужно хотя бы ${count(EVERY, 'оценка', 'оценки', 'оценок')}. Лучше всего помогают ответы на вопрос «Что не так?».<//>`}
  `;
}
