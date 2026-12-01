/// <reference lib="webworker" />

import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: { url: string; revision: string | null }[] }

self.skipWaiting()
clientsClaim()
cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), {
  denylist: [/^\/auth\//, /^\/rest\//],
}))

self.addEventListener('push', (event) => {
  event.waitUntil(self.registration.showNotification('Pocko', {
    body: 'You have a private reminder. Open Pocko to view it.',
    icon: '/pocko-192.png',
    badge: '/pocko-192.png',
    tag: 'pocko-reminder',
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const home = new URL('/?reminders=1', self.location.origin)
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const existing = open.find((client) => new URL(client.url).origin === home.origin)
    if (existing) {
      await existing.navigate(home.href)
      await existing.focus()
    } else {
      await self.clients.openWindow(home.href)
    }
  })())
})
