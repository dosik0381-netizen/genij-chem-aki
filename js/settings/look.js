import { useState } from '../../vendor/preact-hooks.js';
import { html } from '../html.js';
import { canNotify, notificationsBlocked, notificationsOn, switchNotifications } from '../notify.js';
import { THEMES, setTheme, themeChoice } from '../theme.js';
import { Group, Segmented, Switch } from '../ui/basics.js';

export function LookSection() {
  const [theme, setChoice] = useState(themeChoice);
  const [notify, setNotify] = useState(notificationsOn);
  const [blocked, setBlocked] = useState(notificationsBlocked);
  const choose = (id) => {
    setTheme(id);
    setChoice(id);
  };
  const toggle = async (on) => {
    setNotify(await switchNotifications(on));
    setBlocked(notificationsBlocked());
  };
  const hint = !canNotify()
    ? 'Этот браузер не умеет показывать уведомления на этой странице.'
    : blocked
      ? 'Браузер запретил уведомления. Разрешите их для этого сайта в настройках браузера.'
      : 'Сообщим, когда фото или видео готово, а вы смотрите другую вкладку';
  return html`
    <section class="panel">
      <${Group} label="Тема"><${Segmented} stacked label="Тема" options=${THEMES} value=${theme} onChange=${choose} /><//>
    </section>
    <section class="panel">
      <${Switch} label="Уведомления" hint=${hint} checked=${notify} disabled=${!canNotify() || blocked} onChange=${toggle} />
    </section>
  `;
}
