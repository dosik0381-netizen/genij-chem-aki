import { useEffect, useState } from '../../vendor/preact-hooks.js';
import * as api from '../api.js';
import { attempt } from '../actions.js';
import { html } from '../html.js';
import { go } from '../router.js';
import { NavList, Page, Split } from './page.js';
import { leave, refreshBoot, signOut } from '../session.js';
import { Avatar } from '../settings/account.js';
import { LookSection } from '../settings/look.js';
import { useStore } from '../store.js';
import { fileSize, files } from '../text.js';
import { Button, CopyButton, ErrorNotice, TextField } from '../ui/basics.js';
import { ask } from '../ui/dialog.js';
import { Icon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';
import { GoogleButton } from './google-button.js';

const SECTIONS = [
  { id: 'storage', title: 'Хранение', text: 'где лежат фото и чаты', icon: 'download', View: StorageSection },
  { id: 'look', title: 'Вид и уведомления', text: 'тема, сообщения о готовых работах', icon: 'sun', View: LookSection },
  { id: 'account', title: 'Вход через Google', text: 'имя и фото, по желанию', icon: 'user', View: GoogleSection },
  { id: 'about', title: 'Как это работает', text: 'бесплатные сервисы и их правила', icon: 'info', View: AboutSection },
];

/** «Ещё» of the version for a phone: nothing here needs a server or a paid key. */
export function SettingsScreen({ section }) {
  const user = useStore((s) => s.user);
  const app = useStore((s) => s.boot?.app);
  const open = SECTIONS.find((item) => item.id === section);
  const current = open ?? SECTIONS[0];
  useEffect(() => {
    if (section && !open) go('/settings', { replace: true });
  }, [section, Boolean(open)]);
  const side = html`<div class="side settings__side">
    <h1 class="side__title">Ещё</h1>
    <${NavList}
      label="Разделы настроек"
      current=${section ? current.id : null}
      items=${SECTIONS.map(({ id, title, text, icon }) => ({
        ...{ id, title, href: `#/settings/${id}` },
        text: id === 'account' && user.google ? user.email : text,
        icon: id === 'account' && user.google ? html`<${Avatar} user=${user} size=${24} />` : html`<${Icon} name=${icon} />`,
      }))}
    />
    <p class="side__note small muted">${app.name}, версия ${app.version}</p>
  </div>`;
  return html`<${Split} label="Разделы настроек" side=${side} showSide=${!open}>
    <${Page} class="settings" title=${current.title} onBack=${() => go('/settings')}>
      <div class="column settings__column" key=${current.id}>
        <h2 class="column__title only-wide">${current.title}</h2>
        <${current.View} />
      </div>
    <//>
  <//>`;
}

function StorageSection() {
  const [facts, setFacts] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => void api.storageFacts().then(setFacts, () => {}), []);
  const erase = async () => {
    const sure = await ask({
      title: 'Удалить всё?',
      text: 'Исчезнут все фото, ролики, чаты, стили и записи в этом браузере. Вернуть их нельзя. Нужное сначала скачайте.',
      confirm: 'Удалить навсегда',
      typed: 'удалить',
      danger: true,
    });
    if (!sure) return;
    setBusy(true);
    await attempt(async () => {
      await api.deleteMe();
      await leave();
    });
    setBusy(false);
  };
  return html`
    <section class="panel">
      <p class="lead">Всё хранится только в этом браузере на этом устройстве. Копии в интернете нет.</p>
      <ul class="points">
        <li>На другом телефоне и в другом браузере галерея будет пустой.</li>
        <li>Если очистить данные браузера, фото и чаты исчезнут.</li>
        <li>Браузер может удалить их и сам, если давно сюда не заходить. Safari на iPhone делает так через неделю.</li>
        <li>Дорогое скачивайте или отправляйте себе: под каждым фото и роликом есть «Скачать».</li>
      </ul>
      ${facts ? html`<p class="muted">Сейчас здесь ${files(facts.files)}, занято ${fileSize(facts.usage)}. ${facts.persisted ? 'Браузер обещал не удалять их сам.' : 'Браузер не обещал хранить их всегда.'}</p>` : null}
    </section>
    <section class="panel">
      <h2 class="panel__title">Удалить всё</h2>
      <p class="muted">Стирает всё, что этот сайт сохранил в браузере.</p>
      <div><${Button} kind="danger" busy=${busy} onClick=${erase}>Удалить всё<//></div>
    </section>
  `;
}

function GoogleSection() {
  const user = useStore((s) => s.user);
  const auth = useStore((s) => s.boot.auth);
  const { clientId, fromFile } = api.googleSettings();
  const [text, setText] = useState(clientId);
  const [error, setError] = useState(null);
  const save = async (event) => {
    event.preventDefault();
    setError(null);
    try {
      api.saveGoogleClientId(text);
      await refreshBoot();
      toast({ text: text.trim() ? 'Client ID сохранён в этом браузере' : 'Вход через Google выключен' });
    } catch (problem) {
      setError(problem.message);
    }
  };
  return html`
    <section class="panel">
      <p class="lead">Вход только показывает здесь ваше имя и фото. Галерея и чаты всё равно остаются в этом браузере и на другой телефон не переносятся.</p>
      ${user.google
        ? html`<div class="person">
              <${Avatar} user=${user} size=${56} />
              <p class="person__text"><strong class="wrap-anywhere">${user.name}</strong><span class="muted wrap-anywhere">${user.email}</span></p>
            </div>
            <div><${Button} icon="sign-out" onClick=${() => attempt(signOut)}>Выйти<//></div>
            <p class="small muted">Фото и чаты после выхода останутся в этом браузере.</p>`
        : auth
          ? html`<div class="stack stack--s"><${GoogleButton} clientId=${auth.clientId} /></div>`
          : null}
    </section>
    ${fromFile
      ? null
      : html`<section class="panel">
          <h2 class="panel__title">${clientId ? 'Client ID' : 'Как включить'}</h2>
          <p class="muted">Google просит один раз зарегистрировать сайт. Это бесплатно, но удобнее с компьютера. Без этого всё остальное работает.</p>
          <ol class="guide">
            <li><p>Откройте <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noopener noreferrer">раздел «Клиенты» в Google Cloud</a> и создайте клиент типа «Веб-приложение».</p></li>
            <li><p>В «Авторизованные источники JavaScript» добавьте этот адрес: <strong class="wrap-anywhere">${location.origin}</strong></p></li>
            <li><p>Скопируйте Client ID и вставьте сюда. Client Secret не нужен.</p></li>
          </ol>
          <div><${CopyButton} text=${location.origin} label="Скопировать адрес" /></div>
          <form class="stack" onSubmit=${save}>
            <${TextField} label="Client ID" value=${text} onInput=${setText} error=${error} placeholder="….apps.googleusercontent.com" autocomplete="off" autocapitalize="off" spellcheck=${false} />
            <div><${Button} type="submit" disabled=${text.trim() === clientId}>Сохранить<//></div>
          </form>
        </section>`}
  `;
}

function AboutSection() {
  return html`<section class="panel">
    <p class="lead">Сайт работает без своего сервера и без ключей. Денег он не просит.</p>
    <ul class="points">
      <li>Фото рисует сервис pollinations.ai по вашему описанию. Он даёт одно фото примерно в 45 секунд на одну сеть, очередь мы ждём сами. Дневного лимита сервис не объявлял, но может изменить правила.</li>
      <li>На фото остаётся знак pollinations.ai.</li>
      <li>Сервис понимает только английский. Русский и казахский текст переводит MyMemory, у него есть бесплатная норма на день. Если она кончилась, пишите описание по-английски, а в историю можно поставить свои фото.</li>
      <li>История с озвучкой: по картинке на каждую фразу, голос, слова на экране и музыка. Восемь картинок сервис рисует около шести минут. Если работа прервётся, нажмите «Повторить»: готовые картинки сохранятся.</li>
      <li>Голос делает сам телефон, программой Piper. Первый раз он скачивается с huggingface.co: казахский до 45 МБ (ISSAI до 145 МБ), русский до 90 МБ. Потом голос остаётся в браузере, его стирает «Удалить всё». Слышно, что читает программа, и ударения бывают неверными.</li>
      <li>Голоса: Kazakh TTS от ISSAI (лицензия CC BY 4.0) и «Дмитрий» от NabuCasa (CC0). Другие программы и лицензии перечислены <a href="voice/LICENSES.txt" target="_blank" rel="noopener noreferrer">в этом файле</a>.</li>
      <li>Ролик из фото собирает само устройство: камера двигается по фото, люди и вещи на них не шевелятся, звука нет. Ваши фото при этом никуда не отправляются.</li>
      <li>Пока фото или ролик готовится, не закрывайте страницу и не выключайте экран.</li>
      <li>В pollinations.ai и MyMemory уходят описания и тексты историй, а вместе с ними ваши заметки и свои стили. Не пишите в них личное.</li>
      <li>Если диктовать голосом, речь распознаёт браузер, обычно через сервис своего разработчика.</li>
    </ul>
  </section>`;
}
