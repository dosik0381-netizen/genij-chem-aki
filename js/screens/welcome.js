import { useState } from '../../vendor/preact-hooks.js';
import * as api from '../api.js';
import { html } from '../html.js';
import { refreshBoot } from '../session.js';
import { useStore } from '../store.js';
import { Button, ErrorNotice } from '../ui/basics.js';
import { FocusFrame } from '../ui/frame.js';
import { GoogleButton } from './google-button.js';

/** The first screen of the version for a phone: what this is, where everything is kept, and one button. */
export function WelcomeScreen() {
  const boot = useStore((s) => s.boot);
  const [state, setState] = useState({ busy: false, error: null });
  const enter = async () => {
    setState({ busy: true, error: null });
    try {
      await api.start();
      await refreshBoot();
    } catch (error) {
      setState({ busy: false, error });
    }
  };
  const { auth } = boot;
  return html`<main class="welcome">
    <div class="welcome__scene" aria-hidden="true">
      <picture>
        <source srcset="img/scene-1.webp" media="(min-width: 1024px)" />
        <img src="img/scene-2.webp" alt="" onError=${(event) => (event.currentTarget.hidden = true)} />
      </picture>
      <${FocusFrame} />
    </div>
    <div class="welcome__body">
      <div>
        <h1 class="welcome__name">${boot.app.name}</h1>
        <p class="welcome__text">Опишите словами, что хотите увидеть. Помощник сделает фото и короткий ролик из него, бесплатно.</p>
      </div>
      <div class="stack stack--s">
        ${state.error ? html`<${ErrorNotice} error=${state.error} />` : null}
        ${auth ? html`<${GoogleButton} clientId=${auth.clientId} />` : null}
        <${Button} kind=${auth ? 'plain' : 'primary'} wide busy=${state.busy} onClick=${enter}>${auth ? 'Продолжить без Google' : 'Начать'}<//>
        ${auth ? html`<p class="small muted">Вход через Google только покажет здесь ваше имя и фото.</p>` : null}
        <p class="small muted">Фото и чаты хранятся только в этом браузере на этом устройстве. Описания уходят на pollinations.ai, русский текст ещё и в переводчик MyMemory.</p>
      </div>
    </div>
  </main>`;
}
