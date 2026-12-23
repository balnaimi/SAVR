// Migration worker for visitors who still have the withdrawn browser-preview PWA registered.
//
// The previous website shipped a Workbox service worker at this URL with an auto-update client.
// This replacement clears the preview caches and takes over with no fetch handler, so all requests
// go to the network. The old page's auto-update client reloads once the replacement activates, and
// the current website then unregisters this migration registration. New visitors never register it.

const scope = self.registration.scope
const scopePath = new URL(scope).pathname

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      if ('caches' in self) {
        const keys = await caches.keys()
        await Promise.all(
          keys.filter((key) => key.includes(scopePath)).map((key) => caches.delete(key))
        )
      }

      await self.clients.claim()
    })()
  )
})
