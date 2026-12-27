// Penerima notifikasi push. Sengaja tidak menyimpan halaman, jadi aplikasi selalu versi terbaru.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// Satu notifikasi untuk pengingat dan satu untuk apresiasi. Pesan berikutnya digabung ke notifikasi
// yang masih tampil, tanpa bunyi lagi, supaya HP tidak ramai.
const ACTIONS = { ingat: 'mengingatkanmu', apresiasi: 'mengapresiasi murojaahmu', minta: 'minta disimak', hasil: 'sudah menyimak bacaanmu', makasih: 'bilang makasih' };
// Kabar Minta disimak tidak membawa pesan sendiri, dan dibuka di Beranda
const REVIEW_TEXTS = { minta: 'Ketuk untuk mendengarkan bacaannya', hasil: 'Ketuk untuk melihat hasilnya', makasih: 'Kamu sudah menyimak bacaannya' };
self.addEventListener('push', e => {
  let data = {};
  try { data = e.data.json(); } catch (err) {}
  e.waitUntil((async () => {
    const known = ACTIONS[data.kind] && data.from;
    const shown = known ? await self.registration.getNotifications({ tag: data.kind }) : [];
    const earlier = shown.flatMap(n => n.data?.messages || []).filter(m => m.from !== data.from);
    const messages = known ? [{ from: data.from, text: REVIEW_TEXTS[data.kind] || data.text }, ...earlier] : [];
    const others = messages.length - 1;
    await self.registration.showNotification(known ? `${data.from}${others ? ` dan ${others} teman lain` : ''} ${ACTIONS[data.kind]}` : 'SmartMurojaah', {
      body: !known ? 'Ada pesan dari temanmu' : others ? messages.slice(0, 4).map(m => `${m.from}: ${m.text}`).join('\n') : messages[0].text,
      tag: known ? data.kind : 'lain',
      data: { messages },
      icon: '/img/ikon-192.png',
      badge: '/img/ikon-badge.png',
      lang: 'id',
    });
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const page = e.notification.tag in REVIEW_TEXTS ? 'simak' : 'teman';
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!open) return self.clients.openWindow('/?buka=' + page);
    await open.focus();
    open.postMessage('buka-' + page);
  })());
});
