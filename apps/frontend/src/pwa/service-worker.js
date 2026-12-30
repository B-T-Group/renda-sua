/* eslint-disable no-restricted-globals */
/* eslint-disable no-undef */

import { clientsClaim } from 'workbox-core';
import { precacheAndRoute, createHandlerBoundToURL } from 'workbox-precaching';
import { registerRoute, setCatchHandler } from 'workbox-routing';
import { StaleWhileRevalidate, NetworkFirst, NetworkOnly } from 'workbox-strategies';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { ExpirationPlugin } from 'workbox-expiration';

// Workbox is injected at build time (InjectManifest).
// eslint-disable-next-line no-underscore-dangle
self.__WB_DISABLE_DEV_LOGS = true;

clientsClaim();

// Precache build assets + app shell
precacheAndRoute(self.__WB_MANIFEST);

// SPA navigation fallback: serve cached index.html (never for Universal Link files)
registerRoute(
  ({ request, url }) =>
    request.mode === 'navigate' &&
    !url.pathname.startsWith('/.well-known/') &&
    url.pathname !== '/apple-app-site-association',
  createHandlerBoundToURL('/index.html')
);

// Static assets (same-origin): SWR for quick loads + background refresh
registerRoute(
  ({ request, url }) =>
    url.origin === self.location.origin &&
    (request.destination === 'style' ||
      request.destination === 'script' ||
      request.destination === 'worker' ||
      request.destination === 'image' ||
      request.destination === 'font'),
  new StaleWhileRevalidate({
    cacheName: 'rendasua-static-v1',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 }),
    ],
  })
);

// i18n locales (same-origin): cache JSON for app-shell offline
registerRoute(
  ({ url }) => url.origin === self.location.origin && url.pathname.startsWith('/locales/'),
  new StaleWhileRevalidate({
    cacheName: 'rendasua-locales-v1',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 50, maxAgeSeconds: 60 * 60 * 24 * 30 }),
    ],
  })
);

// API requests: prefer network; avoid caching authenticated JSON by default.
registerRoute(
  ({ url }) => url.pathname.startsWith('/api/'),
  new NetworkFirst({
    cacheName: 'rendasua-api-v1',
    networkTimeoutSeconds: 5,
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxEntries: 50, maxAgeSeconds: 60 }),
    ],
  })
);

// Hasura/Auth0 are cross-origin in this app; don't cache by default.
registerRoute(
  ({ url }) => url.origin !== self.location.origin,
  new NetworkOnly()
);

setCatchHandler(async ({ event }) => {
  if (event.request.destination === 'document') {
    return caches.match('/index.html');
  }
  return Response.error();
});

// --- Custom logic preserved from previous SW (push + background sync) ---

const SYNC_TAG = 'agent-location-update';
const CACHE_NAME = 'rendasua-location-cache-v1';
const ORDER_INTERRUPT_EVENTS = new Set([
  'order_created',
  'order_acceptance_activate',
  'order_acceptance_reminder',
]);
const STORE_PICKUP_REMINDER_EVENT = 'store_pickup_reminder';
const ORDER_READY_REMINDER_EVENT = 'order_ready_reminder';

function withLocationQuery(url, locationId) {
  if (!locationId || typeof url !== 'string') return url || '/';
  if (url.includes('locationId=')) return url;
  return `${url}${url.includes('?') ? '&' : '?'}locationId=${encodeURIComponent(locationId)}`;
}
const ORDER_READY_REMINDER_FIELDS = [
  'orderNumber',
  'itemName',
  'itemCount',
  'pickupAt',
  'reminderKind',
];

self.addEventListener('install', () => {
  // Activate new SW as soon as it’s ready.
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    })()
  );
});

// Allow the app to request immediate activation.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (event.data?.type === 'LOCATION_SYNC_DATA') {
    const { location, authToken, apiUrl } = event.data;
    executeLocationUpdate(location, authToken, apiUrl).catch(() => undefined);
    return;
  }

  if (event.data?.type === 'AUTH_TOKEN_UPDATE') {
    storeAuthToken(event.data.token).catch(() => undefined);
  }
});

self.addEventListener('push', (event) => {
  let data = { title: 'Rendasua', body: '', url: '/' };
  if (event.data) {
    try {
      data = { ...data, ...event.data.json() };
    } catch (e) {
      data.body = event.data.text();
    }
  }
  const requestId =
    typeof data.requestId === 'string' && data.requestId.trim()
      ? data.requestId.trim()
      : null;
  const orderId =
    typeof data.orderId === 'string' && data.orderId.trim()
      ? data.orderId.trim()
      : typeof data.order_id === 'string' && data.order_id.trim()
        ? data.order_id.trim()
        : null;
  const locationId =
    typeof data.locationId === 'string' && data.locationId.trim()
      ? data.locationId.trim()
      : null;
  const clickUrl = withLocationQuery(data.url || '/', locationId);
  event.waitUntil(
    (async () => {
      await postOrderInterruptToClients(data, orderId);
      await postStorePickupReminderToClients(data, orderId);
      await postOrderReadyReminderToClients(data, orderId, false);
      try {
        await self.registration.showNotification(data.title || 'Rendasua', {
          body: data.body,
          icon: '/favicon.ico',
          badge: '/favicon.ico',
          data: {
            url: clickUrl,
            locationId,
            orderId,
            requestId,
            event:
              typeof data.event === 'string' ? data.event : undefined,
            orderNumber:
              typeof data.orderNumber === 'string'
                ? data.orderNumber
                : undefined,
            ...(data.event === ORDER_READY_REMINDER_EVENT
              ? readyReminderFields(data)
              : {}),
          },
          tag: requestId
            ? `transfer-${requestId}`
            : data.orderId
              ? `order-${data.orderId}`
              : 'rendasua-notification',
          requireInteraction: true,
          // The T-15 reminder should alert again over the T-30 one (same order tag).
          renotify: data.event === ORDER_READY_REMINDER_EVENT,
        });
      } catch (e) {
        // no-op
      }
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  let notificationUrl = event.notification.data?.url || '/';
  // Push handling may already have appended locationId to the default root.
  if (notificationUrl === '/' || notificationUrl.startsWith('/?')) {
    const params = new URLSearchParams(notificationUrl.slice(2));
    params.set('openApp', '1');
    notificationUrl = '/?' + params.toString();
  }
  const url = withLocationQuery(
    notificationUrl,
    event.notification.data?.locationId
  );
  const clickEvent = event.notification.data?.event;
  const orderId = event.notification.data?.orderId;
  const orderNumber = event.notification.data?.orderNumber;
  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      if (clickEvent === STORE_PICKUP_REMINDER_EVENT && orderId) {
        if (clientList.length > 0) {
          await clientList[0].focus();
          clientList.forEach((client) =>
            client.postMessage({
              type: 'store-pickup-reminder',
              orderId,
              orderNumber,
              url,
            })
          );
          return;
        }
      }
      if (clickEvent === ORDER_READY_REMINDER_EVENT && orderId) {
        const payload = {
          orderId,
          url,
          ...readyReminderFields(event.notification.data),
        };
        if (clientList.length > 0) {
          await clientList[0].focus();
          clientList.forEach((client) =>
            client.postMessage({
              type: 'order-ready-reminder',
              fromClick: true,
              ...payload,
            })
          );
          return;
        }
        if (self.clients.openWindow) {
          // No window open: the order page opens the dialog from this param.
          const kind = Number(payload.reminderKind) === 15 ? 15 : 30;
          const sep = url.includes('?') ? '&' : '?';
          await self.clients.openWindow(`${url}${sep}readyReminder=${kind}`);
          return;
        }
      }
      if (clientList.length > 0) {
        clientList[0].focus();
        clientList[0].navigate(url);
      } else if (self.clients.openWindow) {
        self.clients.openWindow(url);
      }
    })()
  );
});

self.addEventListener('sync', (event) => {
  if (event.tag === SYNC_TAG) {
    event.waitUntil(handleLocationSync());
  }
});

async function executeLocationUpdate(location, authToken, apiUrl) {
  try {
    const base = (apiUrl || '').replace(/\/$/, '');
    const response = await fetch(`${base}/locations/agent/me`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        latitude: location.latitude,
        longitude: location.longitude,
      }),
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const result = await response.json();
    if (result.success === false) {
      const msg = result.error || result.message || 'Update failed';
      throw new Error(typeof msg === 'string' ? msg : 'Update failed');
    }

    return true;
  } catch (error) {
    const message = error?.message || '';
    const isFkOrInvalid =
      message.includes('foreign key') || message.includes('violates foreign key');

    if (isFkOrInvalid) {
      try {
        const clients = await self.clients.matchAll({ includeUncontrolled: true });
        clients.forEach((client) => client.postMessage({ type: 'CLEAR_STORED_LOCATION' }));
      } catch (e) {
        // no-op
      }
    }
    return false;
  }
}

async function handleLocationSync() {
  try {
    const clients = await self.clients.matchAll({ includeUncontrolled: true });
    if (clients.length === 0) return;

    clients[0].postMessage({ type: 'REQUEST_LOCATION_SYNC' });
  } catch (error) {
    // no-op
  }
}

async function postOrderInterruptToClients(data, orderId) {
  const eventName =
    typeof data?.event === 'string' && ORDER_INTERRUPT_EVENTS.has(data.event)
      ? data.event
      : null;
  if (!eventName) return;
  try {
    const windowClients = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    });
    windowClients.forEach((client) =>
      client.postMessage({
        type: 'order-interrupt',
        event: eventName,
        orderId,
        url: data?.url || '/',
      })
    );
  } catch (error) {
    // no-op
  }
}

async function postStorePickupReminderToClients(data, orderId) {
  if (data?.event !== STORE_PICKUP_REMINDER_EVENT || !orderId) return;
  try {
    const windowClients = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    });
    windowClients.forEach((client) =>
      client.postMessage({
        type: 'store-pickup-reminder',
        orderId,
        orderNumber:
          typeof data?.orderNumber === 'string' ? data.orderNumber : undefined,
        url: data?.url || '/',
      })
    );
  } catch (error) {
    // no-op
  }
}

function readyReminderFields(source) {
  const out = {};
  ORDER_READY_REMINDER_FIELDS.forEach((key) => {
    const value = source?.[key];
    if (typeof value === 'string' || typeof value === 'number') out[key] = value;
  });
  return out;
}

async function postOrderReadyReminderToClients(data, orderId, fromClick) {
  if (data?.event !== ORDER_READY_REMINDER_EVENT || !orderId) return;
  try {
    const windowClients = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    });
    windowClients.forEach((client) =>
      client.postMessage({
        type: 'order-ready-reminder',
        fromClick,
        orderId,
        url: data?.url || '/',
        ...readyReminderFields(data),
      })
    );
  } catch {
    // no-op
  }
}

async function storeAuthToken(token) {
  try {
    const db = await openAuthDB();
    if (!db) return;
    const transaction = db.transaction(['tokens'], 'readwrite');
    const store = transaction.objectStore('tokens');
    await store.put({ id: 'auth_token', value: token });
  } catch (error) {
    // no-op
  }
}

function openAuthDB() {
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open('rendasua-auth', 1);
      request.onerror = () => resolve(null);
      request.onsuccess = () => resolve(request.result);
      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains('tokens')) {
          db.createObjectStore('tokens', { keyPath: 'id' });
        }
      };
    } catch (error) {
      resolve(null);
    }
  });
}

