import { useEffect, useRef } from '../../vendor/preact-hooks.js';
import { useFree } from '../engine.js';
import { html } from '../html.js';
import { go } from '../router.js';
import { writeJson } from '../storage.js';
import { resetStudioForm, studioTab, studioTabs } from '../studio-form.js';
import { EditForm } from '../studio/edit.js';
import { PhotoForm } from '../studio/photo.js';
import { StoryForm } from '../studio/story.js';
import { StudioResults } from '../studio/results.js';
import { VideoForm } from '../studio/video.js';
import { useStore } from '../store.js';
import { usd } from '../text.js';
import { Button, Segmented } from '../ui/basics.js';
import { Page } from './page.js';

const FORMS = { photo: PhotoForm, video: VideoForm, edit: EditForm, story: StoryForm };
const wide = matchMedia('(min-width: 1024px)');

/** Full control without the assistant: a form and its results side by side. */
export function StudioScreen() {
  const tab = studioTab();
  const results = useRef(null);
  useEffect(() => writeJson('studio.tab', tab), [tab]);
  const free = useFree();
  const today = useStore((s) => s.today);
  const Form = FORMS[tab];
  // On a phone the results are far below the button.
  const showResults = () => {
    if (wide.matches) return;
    // Only this list moves: `scrollIntoView` also pushes the whole page up when the results are short.
    const list = results.current.closest('.page__scroll');
    list.scrollTo({ top: list.scrollTop + results.current.getBoundingClientRect().top - list.getBoundingClientRect().top - 12, behavior: 'smooth' });
  };
  return html`<${Page}
    class="studio"
    title="Студия"
    actions=${html`${free || !today ? null : html`<span class="studio__today small muted numbers">сегодня ${usd(today.spentUsd)} из ${usd(today.limitUsd)}</span>`}
      <${Button} kind="quiet" size="s" onClick=${() => resetStudioForm(tab)}>Очистить<//>`}
  >
    <div class="studio__inner">
      <div class="studio__form">
        <${Segmented} label="Что делаем" options=${studioTabs()} value=${tab} onChange=${(id) => go(`/studio/${id}`, { replace: true })} />
        <${Form} key=${tab} onStarted=${showResults} />
      </div>
      <section class="studio__results" aria-label="Результаты" ref=${results}><${StudioResults} /></section>
    </div>
  <//>`;
}
