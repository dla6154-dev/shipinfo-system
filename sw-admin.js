// 운항관리자용: 선사 사용 신청 알림 (특보 알림은 sw.js). 범위는 ./admin-alert/ 이라 앱 화면에는 관여하지 않는다
const APP = new URL('./', self.location.href).href;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('push', (e) => {
  const data = e.data ? e.data.json() : {};
  e.waitUntil(self.registration.showNotification(data.title || '선사 사용 신청', {
    body: data.body || '',
    icon: APP + 'icon-192.png',
    badge: APP + 'icon-96.png',
    tag: data.tag || 'access-request',
    renotify: true,
    vibrate: [200, 100, 200],
  }));
});

// 누르면 앱을 열고 회원가입 허가 화면으로 보낸다
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const list = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = list.find((c) => [APP, APP + 'index.html'].includes(c.url.split(/[?#]/)[0]) && 'focus' in c);
    if (!app) return clients.openWindow(APP + '?go=access');
    app.postMessage({ type: 'access-request-tapped' });
    return app.focus();
  })());
});
