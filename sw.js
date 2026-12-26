// Penerima notifikasi push. Sengaja tidak menyimpan halaman, jadi aplikasi selalu versi terbaru.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  let data = {};
  try { data = e.data.json(); } catch (err) {}
  e.waitUntil(self.registration.showNotification(data.title || 'Murajaah', {
    body: data.body || 'Ada pesan dari temanmu',
    icon: '/img/ikon-192.png',
    badge: '/img/ikon-badge.png',
    lang: 'id',
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!open) return self.clients.openWindow('/?buka=teman');
    await open.focus();
    open.postMessage('buka-teman');
  })());
});
