/** What this copy of the app can do: the free mode (default) or the paid Google models. See SPEC.md, section 9. */
import { FREE, IMAGE_ASPECTS, VIDEO_RESOLUTIONS } from '../shared/options.js';
import { getState, useStore } from './store.js';

export const isFree = (state = getState()) => state.boot?.engine !== 'gemini';
export const useFree = () => useStore(isFree);

/** The version for a phone (web/): no server, everything is kept in this browser. */
export const isLocal = (state = getState()) => Boolean(state.boot?.app.local);

/** The simple assistant knows only commands: it cannot look at pictures or write descriptions. */
export const hasSmartBrain = (state = getState()) => Boolean(state.boot?.brain) && state.boot.brain.id !== 'simple';
export const useSmartBrain = () => useStore(hasSmartBrain);

export const FREE_ASPECTS = IMAGE_ASPECTS.filter(({ id }) => FREE.imageAspects.includes(id));
export const FREE_RESOLUTIONS = VIDEO_RESOLUTIONS.filter(({ id }) => FREE.videoResolutions.includes(id));

/** Keep a remembered value only if it is possible now. */
export const oneOf = (options, value, fallback) => (options.some((option) => option.id === value) ? value : fallback);
