/** Values of the studio forms. They survive visits to other screens and reloads. */
import { useEffect, useReducer } from '../vendor/preact-hooks.js';
import { DEFAULTS, LIMITS, VIDEO_DURATION_SHORT } from '../shared/options.js';
import { isFree, isLocal } from './engine.js';
import { currentRoute, go } from './router.js';
import { readJson, writeJson } from './storage.js';
import { getState, setState } from './store.js';
import { toast } from './ui/toast.js';

const STUDIO_TABS = [
  { id: 'photo', label: 'Фото', icon: 'image' },
  { id: 'video', label: 'Видео', icon: 'video' },
  { id: 'story', label: 'История', icon: 'mic' },
  { id: 'edit', label: 'Правка', icon: 'edit' },
];

/** Changing finished photos and videos needs the paid mode; stories with a voice are made only by the version for a phone. */
export const studioTabs = () => STUDIO_TABS.filter(({ id }) => (id === 'edit' ? !isFree() : id === 'story' ? isLocal() : true));

const forms = {};
const listeners = new Set();

function blank(tab) {
  const prefs = getState().user?.prefs ?? {};
  const common = { prompt: '', refs: [], styleId: null, characterIds: [], enhance: prefs.autoEnhance ?? true };
  const image = { ...DEFAULTS.image, aspectRatio: null, ...prefs.image };
  const video = { ...DEFAULTS.video, ...prefs.video };
  return {
    photo: { ...common, ...image },
    video: { ...common, ...video, way: 'text', firstId: null, lastId: null, freeWay: 'photos', photoIds: [], motion: 'auto' },
    story: { text: '', scenes: null, kept: [], language: null, voiceId: null, music: true, subtitles: true },
    edit: {
      ...common,
      sourceId: null,
      maskId: null,
      action: 'words',
      subject: '',
      aspectRatio: null,
      size: image.size,
      count: 1,
      upscaleSize: '4K',
      cutoutSize: '2K',
      resolution: video.resolution,
      durationS: VIDEO_DURATION_SHORT.default,
    },
  }[tab];
}

export function getStudioForm(tab) {
  forms[tab] ??= { ...blank(tab), ...readJson(`studio.${tab}`) };
  return forms[tab];
}

export function patchStudioForm(tab, patch) {
  forms[tab] = { ...getStudioForm(tab), ...patch };
  writeJson(`studio.${tab}`, forms[tab]);
  for (const listener of [...listeners]) listener();
}

export function resetStudioForm(tab) {
  forms[tab] = blank(tab);
  writeJson(`studio.${tab}`, null);
  for (const listener of [...listeners]) listener();
}

/** Another person signed in: their forms start empty. */
export function forgetStudioForms() {
  for (const tab of Object.keys(forms)) delete forms[tab];
}

export function useStudioForm(tab) {
  const [, update] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    listeners.add(update);
    return () => listeners.delete(update);
  }, []);
  return [getStudioForm(tab), (patch) => patchStudioForm(tab, patch)];
}

/** Open the studio with some fields already filled in. */
export function openStudio(tab, patch) {
  patchStudioForm(tab, patch);
  setState({ viewer: null });
  go(`/studio/${tab}`);
}

export function addExample(asset) {
  const { refs } = getStudioForm('photo');
  if (refs.includes(asset.id)) return openStudio('photo', {});
  if (refs.length >= LIMITS.imageRefsMax) return toast({ text: `Примеров может быть не больше ${LIMITS.imageRefsMax}.`, tone: 'warning' });
  openStudio('photo', { refs: [...refs, asset.id] });
  return toast({ text: 'Фото добавлено в примеры', tone: 'good' });
}

export const studioTab = () => {
  const { screen, id } = currentRoute();
  return [screen === 'studio' && id, readJson('studio.tab')].find((name) => studioTabs().some((tab) => tab.id === name)) ?? 'photo';
};
