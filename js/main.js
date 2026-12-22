/** Start of the app: what to show for this person at this address. */
import { useEffect, useState } from '../vendor/preact-hooks.js';
import { html, render } from './html.js';
import { startPreviews } from './previews.js';
import { go, useRoute } from './router.js';
import { WaitingScreen } from './screens/none.js';
import { WelcomeScreen } from './screens/welcome.js';
import { loadBoot, startSession } from './session.js';
import { SECTIONS, Shell } from './shell.js';
import { setState, useStore } from './store.js';
import { startTheme } from './theme.js';
import { ErrorNotice, Loading } from './ui/basics.js';
import { QuestionHost } from './ui/dialog.js';
import { LogoMark } from './ui/frame.js';
import { ToastHost } from './ui/toast.js';
import { startViewport } from './viewport.js';

/** Screens and windows load when they are first needed. */
const PARTS = {
  chat: () => import('./screens/chat.js').then((module) => module.ChatScreen),
  studio: () => import('./screens/studio.js').then((module) => module.StudioScreen),
  gallery: () => import('./screens/gallery.js').then((module) => module.GalleryScreen),
  teach: () => import('./screens/teach.js').then((module) => module.TeachScreen),
  settings: () => import('./screens/settings.js').then((module) => module.SettingsScreen),
  setup: () => import('./screens/none.js').then((module) => module.SetupScreen),
  viewer: () => import('./screens/viewer.js').then((module) => module.ViewerHost),
  style: () => import('./teach/styles.js').then((module) => module.StyleForm),
  character: () => import('./teach/characters.js').then((module) => module.CharacterForm),
};
const ready = {};

/** Draws a part by its name; `quiet` = show nothing while it loads. */
function Part({ name, quiet = false, ...props }) {
  const [state, setLocal] = useState({ name: null, error: null });
  const load = () => {
    setLocal({ name: null, error: null });
    PARTS[name]().then(
      (View) => {
        ready[name] = View;
        setLocal({ name, error: null });
      },
      (error) => {
        console.error(error);
        setLocal({ name: null, error: { message: 'Эта часть страницы не загрузилась. Проверьте интернет.' } });
      },
    );
  };
  useEffect(() => {
    if (!ready[name]) load();
  }, [name]);
  const View = ready[name];
  if (View) return html`<${View} ...${props} />`;
  // A failed import is remembered by the browser, only a new page tries again.
  if (state.error) return quiet ? null : html`<div class="waiting"><${ErrorNotice} error=${state.error} onRetry=${() => location.reload()} /></div>`;
  return quiet ? null : html`<${Loading} />`;
}

function App() {
  const phase = useStore((s) => s.phase);
  const error = useStore((s) => s.bootError);
  if (phase === 'loading') return html`<div class="splash" role="status" aria-label="Загружаю"><${LogoMark} /></div>`;
  if (phase === 'error') return html`<main class="waiting"><${ErrorNotice} error=${error} onRetry=${loadBoot} /></main>`;
  return html`<${Pages} /><${ToastHost} /><${QuestionHost} />`;
}

function Pages() {
  const route = useRoute();
  const boot = useStore((s) => s.boot);
  const user = useStore((s) => s.user);
  const section = SECTIONS.find(({ id }) => id === route.screen);
  // A fresh copy that nobody can sign in to starts with its setup.
  const mustSetUp = !user && !boot.setup.hasOwner && boot.setup.missing.includes('googleClientId');
  const setup = route.screen === 'setup' || mustSetUp;

  useEffect(() => {
    if (user && !section && !setup) go('/chat', { replace: true });
  }, [Boolean(user), section, setup]);
  useEffect(() => {
    if (section?.id === 'gallery' && route.id) setState({ viewer: { ids: [route.id], id: route.id, place: { kind: 'gallery' } } });
  }, [section, route.id]);
  useEffect(() => {
    const place = setup ? 'Настройка' : user?.status === 'active' ? section?.label : null;
    document.title = place ? `${place} · ${boot.app.name}` : boot.app.name;
  }, [boot.app.name, section, setup, user?.status]);

  if (setup) return html`<${Part} name="setup" />`;
  if (!user) return html`<${WelcomeScreen} />`;
  if (user.status !== 'active') return html`<${WaitingScreen} />`;
  const { id } = section ?? SECTIONS[0];
  const props = { chat: { chatId: route.id }, teach: { section: route.id }, settings: { section: route.id } }[id];
  return html`<${Shell} current=${id}><${Part} key=${id} name=${id} ...${props} /><//><${Windows} />`;
}

/** Windows that any screen can open. */
function Windows() {
  const viewer = useStore((s) => Boolean(s.viewer));
  const modal = useStore((s) => s.modal);
  return html`
    ${viewer ? html`<${Part} quiet name="viewer" />` : null}
    ${modal ? html`<${Part} quiet key=${modal.kind} name=${modal.kind} assetIds=${modal.assetIds} onClose=${() => setState({ modal: null })} />` : null}
  `;
}

startTheme();
startViewport();
startPreviews();
render(html`<${App} />`, document.getElementById('app'));
startSession();
