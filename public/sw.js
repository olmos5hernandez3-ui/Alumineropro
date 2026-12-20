const APP_VERSION = '1.0.96';
const CACHE_NAME = `alumineropro-v${APP_VERSION}`;
// Keep precache lean so install never blocks boot; catalog JSON stays supported offline
const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/catalogos/catalogos-oficiales.json',
];

function normalizePushPayload(raw) {
  const fallback = {
    title: 'Recordatorio de Cotización · Aluminero Pro',
    body: 'Tienes una cotización pendiente por dar seguimiento al cliente.',
    tag: 'aluminero-quote-push',
    renotify: true,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    requireInteraction: true,
    actions: [
      { action: 'open-quote', title: 'Abrir cotización' },
      { action: 'snooze-1d', title: 'Posponer 1 día' },
    ],
    data: {
      type: 'quote-followup',
      reminderId: '',
      url: '/?view=hoja',
    },
  };

  if (!raw || typeof raw !== 'object') return fallback;
  const data = raw.data && typeof raw.data === 'object' ? raw.data : {};
  const reminderId = String(raw.reminderId || data.reminderId || '').trim();
  return {
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : fallback.title,
    body: typeof raw.body === 'string' && raw.body.trim() ? raw.body.trim() : fallback.body,
    tag: typeof raw.tag === 'string' && raw.tag.trim() ? raw.tag.trim() : fallback.tag,
    renotify: raw.renotify !== false,
    icon: typeof raw.icon === 'string' && raw.icon.trim() ? raw.icon : fallback.icon,
    badge: typeof raw.badge === 'string' && raw.badge.trim() ? raw.badge : fallback.badge,
    requireInteraction: raw.requireInteraction !== false,
    actions: Array.isArray(raw.actions) && raw.actions.length > 0 ? raw.actions : fallback.actions,
    data: {
      type: 'quote-followup',
      reminderId,
      url:
        typeof data.url === 'string' && data.url.trim()
          ? data.url
          : reminderId
            ? `/?view=hoja&reminderId=${encodeURIComponent(reminderId)}`
            : fallback.data.url,
    },
  };
}

function isOldAppCacheKey(key) {
  return (
    key !== CACHE_NAME &&
    (key.startsWith('alumineropro-') || key.startsWith('aluminero-pro-'))
  );
}

async function purgeOldCaches() {
  // Elimina únicamente cachés viejos de la app sin tocar localStorage, IndexedDB, aluminero_funnel_v1 ni licencias
  const keys = await caches.keys();
  await Promise.all(keys.filter(isOldAppCacheKey).map((key) => caches.delete(key)));
}

/**
 * Estrategia NetworkFirst: intenta red primero (con caché actualizada al vuelo)
 * y recurre a caché únicamente si la red falla o está offline.
 */
async function networkFirst(request, cacheKeyOverride, fetchInit) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(
      fetchInit ? request.url : request,
      fetchInit || undefined
    );
    if (response && (response.ok || response.type === 'opaque')) {
      const targetKey = cacheKeyOverride || request;
      cache.put(targetKey, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    const cached =
      (await cache.match(request)) ||
      (cacheKeyOverride ? await cache.match(cacheKeyOverride) : undefined);
    if (cached) return cached;
    if (request.mode === 'navigate') {
      return (await cache.match('/index.html')) || (await cache.match('/')) || Response.error();
    }
    return Response.error();
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          APP_SHELL_ASSETS.map((asset) =>
            cache.add(new Request(asset, { cache: 'reload' })).catch(() => {})
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    purgeOldCaches()
      .then(() => self.clients.claim())
      .then(() =>
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
          for (const client of clientList) {
            try {
              client.postMessage({ type: 'SW_ACTIVATED', version: APP_VERSION });
            } catch {
              // ignore postMessage errors on closing tabs
            }
          }
        })
      )
  );
});

self.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (msg.type === 'PURGE_OLD_CACHES') {
    event.waitUntil(purgeOldCaches());
    return;
  }
  if (msg.type === 'SHOW_QUOTE_REMINDER') {
    const payload = normalizePushPayload(msg.payload || {});
    event.waitUntil(
      self.registration.showNotification(payload.title, {
        body: payload.body,
        tag: payload.tag,
        renotify: payload.renotify,
        icon: payload.icon,
        badge: payload.badge,
        requireInteraction: payload.requireInteraction,
        actions: payload.actions,
        data: payload.data,
      })
    );
  }
});

self.addEventListener('push', (event) => {
  let raw = {};
  if (event.data) {
    try {
      raw = event.data.json();
    } catch {
      try {
        const text = event.data.text();
        raw = text ? { body: text } : {};
      } catch {
        raw = {};
      }
    }
  }
  const payload = normalizePushPayload(raw);
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag,
      renotify: payload.renotify,
      icon: payload.icon,
      badge: payload.badge,
      requireInteraction: payload.requireInteraction,
      actions: payload.actions,
      data: payload.data,
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  const notification = event.notification;
  const action = event.action || 'open-quote';
  const data = (notification && notification.data) || {};
  const reminderId = typeof data.reminderId === 'string' ? data.reminderId : '';
  notification.close();

  const targetUrl =
    action === 'snooze-1d'
      ? `/?reminderAction=snooze-1d&reminderId=${encodeURIComponent(reminderId)}`
      : typeof data.url === 'string' && data.url.trim()
        ? data.url
        : `/?view=hoja&reminderId=${encodeURIComponent(reminderId)}`;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus().catch(() => {});
          client.postMessage({
            type: 'SW_REMINDER_ACTION',
            action,
            reminderId,
          });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // No interceptar APIs en tiempo real, geolocalización silenciosa, SSE ni rutas internas de dev Vite
  if (
    url.hostname === 'ipwho.is' ||
    (url.origin === self.location.origin &&
      (url.pathname.startsWith('/api/') ||
        url.pathname === '/__aluminero_single.html' ||
        url.pathname.startsWith('/@vite') ||
        url.pathname.startsWith('/@react-refresh') ||
        url.pathname.startsWith('/@fs/') ||
        url.pathname.startsWith('/src/') ||
        url.pathname.startsWith('/node_modules/')))
  ) {
    return;
  }

  // Navegación SPA y index.html: NetworkFirst con respaldo offline
  if (request.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html')) {
    event.respondWith(
      networkFirst(request, '/index.html', {
        cache: 'no-store',
        credentials: 'same-origin',
      })
    );
    return;
  }

  // Fuentes de Google y CDNs confiables: NetworkFirst con respaldo en caché
  if (
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com' ||
    url.hostname === 'cdnjs.cloudflare.com' ||
    url.hostname === 'cdn.jsdelivr.net'
  ) {
    event.respondWith(networkFirst(request));
    return;
  }

  // Todos los recursos de la app del mismo origen (.js, .css, assets, json, imágenes): NetworkFirst
  if (url.origin === self.location.origin) {
    event.respondWith(networkFirst(request));
  }
});
