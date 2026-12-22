/** «Видео готово»: a toast on another screen, a browser notification in a hidden tab. */
import { isFree } from './engine.js';
import { currentRoute, go } from './router.js';
import { readText, writeText } from './storage.js';
import { getState } from './store.js';
import { toast } from './ui/toast.js';

const DONE = {
  image: 'Фото готово',
  image_edit: 'Правка готова',
  upscale: 'Увеличенное фото готово',
  cutout: 'Фон убран',
  video: 'Видео готово',
  video_edit: 'Правка видео готова',
  video_extend: 'Продолжение видео готово',
};

export const jobDoneText = (job) => (job.type === 'image' && job.assets.length > 1 ? 'Фото готовы' : job.type === 'video' && isFree() ? 'Ролик готов' : DONE[job.type]);

export function announceJob(job) {
  const ok = job.status === 'succeeded';
  const place = job.chatId ? `/chat/${job.chatId}` : '/studio';
  if (document.hidden) showNotification(ok ? jobDoneText(job) : 'Не получилось', ok ? job.title || job.prompt : job.error?.message, place);
  if (isOnScreen(job)) return;
  toast({
    text: ok ? jobDoneText(job) : `Не получилось: ${lowerFirst(job.error?.message ?? 'попробуйте ещё раз')}`,
    tone: ok ? 'good' : 'danger',
    action: { label: 'Открыть', onSelect: () => go(place) },
    key: job.id,
  });
}

function isOnScreen(job) {
  const { screen, id } = currentRoute();
  return job.chatId ? screen === 'chat' && id === job.chatId : screen === 'studio';
}

const lowerFirst = (text) => text[0].toLocaleLowerCase('ru') + text.slice(1);

/* Browser notifications */

export const canNotify = () => 'Notification' in window && 'serviceWorker' in navigator && window.isSecureContext;
export const notificationsOn = () => canNotify() && Notification.permission === 'granted' && readText('notifications') === 'on';
export const notificationsBlocked = () => canNotify() && Notification.permission === 'denied';

/** Ask the browser for permission. Returns whether notifications are on now. */
export async function switchNotifications(on) {
  if (!on) {
    writeText('notifications', null);
    return false;
  }
  if ((await Notification.requestPermission()) !== 'granted') return false;
  // Phones show notifications only through a service worker.
  await navigator.serviceWorker.register('sw.js');
  writeText('notifications', 'on');
  return true;
}

async function showNotification(title, body, path) {
  if (!notificationsOn() || !getState().user) return;
  const worker = await navigator.serviceWorker.ready;
  await worker.showNotification(title, { body: (body ?? '').slice(0, 140), icon: 'icons/icon-192.png', tag: path, data: { path }, lang: 'ru' });
}
