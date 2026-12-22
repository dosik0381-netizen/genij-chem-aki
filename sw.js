// Only shows notifications and opens the right screen when one is pressed.
// Nothing is cached: the app always comes fresh from the server.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const address = new URL(`./#${event.notification.data?.path ?? '/chat'}`, self.registration.scope).href;
  event.waitUntil(open(address));
});

async function open(address) {
  const [tab] = await self.clients.matchAll({ type: 'window' });
  if (!tab) return self.clients.openWindow(address);
  await tab.focus();
  return tab.navigate(address);
}
