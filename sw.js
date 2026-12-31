const CACHE_NAME = 'shipinfo-v1';

self.addEventListener('install', (e) => {
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(clients.claim());
});

// 특보 알림 → { 구역·특보종류·예비여부, 해제인지 } (특보가 아니면 null)
function warningInfo(title, tag) {
  const zone = /S\d{7}/.exec(tag || '');
  const level = /^(?:\[[^\]]*\] )?(\S*?)(예비특보|주의보|경보)/.exec(title || '');
  if (!zone || !level) return null;
  return { key: [zone[0], level[1], level[2] === '예비특보'].join('|'), released: /해제$/.test(title) };
}

self.addEventListener('push', (e) => {
  if (!e.data) return;
  const data = e.data.json();
  const title = data.title || '진도 운항관리';
  const options = {
    body: data.body || '',
    icon: '/shipinfo-system/icon-192.png',
    badge: '/shipinfo-system/icon-96.png',
    tag: data.tag || 'shipinfo-warning',
    data: { url: data.url || '/shipinfo-system/' },
  };
  e.waitUntil((async () => {
    const info = warningInfo(title, options.tag);
    if (info?.released) {
      // 해제: 쌓여 있던 같은 구역·같은 특보 알림을 지우고 소리·진동 없이 남긴다 (브라우저가 푸시마다 알림 표시를 요구함)
      const old = await self.registration.getNotifications();
      old.filter((n) => warningInfo(n.title, n.tag)?.key === info.key).forEach((n) => n.close());
      options.silent = true;
    } else {
      options.renotify = true;
      options.vibrate = [200, 100, 200];
    }
    await self.registration.showNotification(title, options);
  })());
});

// 누른 알림의 내용을 이 기기에 잠깐 저장해 두면 앱이 읽어서 안내 창으로 띄운다 (index.html showAlerts)
self.addEventListener('notificationclick', (e) => {
  const n = e.notification;
  n.close();
  const scope = self.registration.scope;
  const alert = { title: n.title, body: n.body, tag: n.tag, at: n.timestamp || Date.now() };
  e.waitUntil((async () => {
    const cache = await caches.open('shipinfo-alert');
    await cache.put(new URL('__alert', scope).href, new Response(JSON.stringify(alert)));
    const list = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    // 드론 서식 같은 다른 화면은 안내 창을 띄울 수 없으므로 앱 화면만 찾는다
    const app = list.find((c) => [scope, scope + 'index.html'].includes(c.url.split(/[?#]/)[0]) && 'focus' in c);
    if (!app) return clients.openWindow(n.data?.url || scope);
    app.postMessage({ type: 'alert-tapped' });
    return app.focus();
  })());
});
