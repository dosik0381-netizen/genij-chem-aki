import { useState } from '../../vendor/preact-hooks.js';
import * as api from '../api.js';
import { attempt } from '../actions.js';
import { html } from '../html.js';
import { leave, signOut } from '../session.js';
import { useStore } from '../store.js';
import { Button, ErrorNotice } from '../ui/basics.js';
import { ask } from '../ui/dialog.js';

/** Photo from Google, or the first letter of the name. */
export function Avatar({ user, size = 40 }) {
  const [broken, setBroken] = useState(false);
  const letter = (user.name || user.email || '?').trim()[0].toLocaleUpperCase('ru');
  const box = { width: `${size}px`, height: `${size}px` };
  if (user.picture && !broken) return html`<img class="avatar" style=${box} src=${user.picture} alt="" referrerpolicy="no-referrer" onError=${() => setBroken(true)} />`;
  return html`<span class="avatar" style=${{ ...box, fontSize: `${size * 0.42}px` }} aria-hidden="true">${letter}</span>`;
}

export function AccountSection() {
  const user = useStore((s) => s.user);
  const demo = useStore((s) => s.boot?.app.demo);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  const out = async (everywhere) => {
    setBusy(everywhere ? 'all' : 'one');
    await attempt(() => signOut({ everywhere }));
    setBusy(null);
  };
  const remove = async () => {
    const sure = await ask({
      title: 'Удалить аккаунт?',
      text: 'Исчезнут все ваши фото, видео, чаты, стили, герои и память. Вернуть их будет нельзя. Нужные файлы сначала скачайте.',
      confirm: 'Удалить навсегда',
      typed: 'удалить',
      danger: true,
    });
    if (!sure) return;
    setBusy('delete');
    setError(null);
    try {
      await api.deleteMe();
      await leave();
    } catch (problem) {
      setError(problem);
    }
    setBusy(null);
  };

  return html`
    <section class="panel">
      <div class="person">
        <${Avatar} user=${user} size=${56} />
        <p class="person__text"><strong class="wrap-anywhere">${user.name}</strong><span class="muted wrap-anywhere">${user.email}</span></p>
      </div>
      <p class="muted">${demo ? 'Это демо-аккаунт. В обычном режиме здесь будет ваш вход через Google.' : 'Вход через Google, пароля нет. Имя, почта и фото обновляются при каждом входе.'}</p>
      <div class="row">
        <${Button} icon="sign-out" busy=${busy === 'one'} onClick=${() => out(false)}>Выйти<//>
        <${Button} busy=${busy === 'all'} onClick=${() => out(true)}>Выйти на всех устройствах<//>
      </div>
    </section>
    <section class="panel">
      <h2 class="panel__title">Удаление аккаунта</h2>
      <p class="muted">Вместе с аккаунтом удалятся все ваши файлы и всё, чему вы научили ассистента.</p>
      ${error ? html`<${ErrorNotice} error=${error} />` : null}
      <div><${Button} kind="danger" busy=${busy === 'delete'} onClick=${remove}>Удалить аккаунт<//></div>
    </section>
  `;
}
