// ════════════════════════════════════════════════════════════
//  INGATKAN & APRESIASI, plus notifikasi push
//  Pengirim memilih: lewat aplikasi (push kalau notifikasi temannya menyala) atau WhatsApp.
//  Server: supabase/pengingat.sql dan supabase/functions/pengingat
// ════════════════════════════════════════════════════════════
// Pilihan pesan siap pakai. Pengirim juga bisa mengetik sendiri.
const NUDGE_TEXTS = {
  ingat: ['Yuk murojaah bestie, 5 menit aja', 'Sudah waktunya murojaah nih sobat, semangat!', 'Lentera murojaahmu belum nyala nih, yuk ditunggu yaa'],
  apresiasi: ['Barakallahu fiik', 'Masyaa Allah, semangat terus', 'Senang murojaah bareng kamu'],
};
const NUDGE_LATER = 'murajaah_notif_nanti';

let _nudge = null;        // isi nudge_state; null = belum dimuat atau fungsi servernya belum terpasang
let _pushSaved = false;   // perangkat ini sudah terdaftar atas akun ini
let _nudgeRequest = 0;

async function loadNudges() {
  const request = ++_nudgeRequest;
  let data = null;
  if (currentUser && _circle?.members.length > 1) {
    try { data = await callCircle('nudge_state', { p_today: localDateStr() }); }
    catch (e) { if (e.code !== 'PGRST202') console.warn('Pengingat gagal dimuat:', e); }
  }
  if (request !== _nudgeRequest) return;
  _nudge = data;
  if (data) await refreshPush();
  drawCircle();
}

async function callSender(body) {
  const { data, error } = await sbClient.functions.invoke('pengingat', { body });
  if (error) throw error;
  return data;
}

// ── Notifikasi di perangkat ini ──
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
// on | ask | install (iPhone harus dari Layar Utama) | blocked | none
function pushStatus() {
  if (!canPush()) return isIos() && !isInstalled() ? 'install' : 'none';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && _pushSaved ? 'on' : 'ask';
}

const keyBytes = key => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function savePush(subscription) {
  const { endpoint, keys } = subscription.toJSON();
  await callCircle('push_save', { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth });
  _pushSaved = true;
}
// Alamat push bisa berganti sendiri, jadi disimpan ulang sekali setiap aplikasi dibuka
async function refreshPush() {
  if (_pushSaved || !canPush() || Notification.permission !== 'granted') return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) await savePush(subscription);
  } catch (e) { console.warn('Notifikasi belum tersambung:', e); }
}

async function turnOnPush() {
  // Izin diminta paling awal: di iPhone harus langsung dari ketukan
  if (await Notification.requestPermission() !== 'granted') {
    showToast(Notification.permission === 'default' && /Android/i.test(navigator.userAgent)
      ? 'Notifikasi belum diizinkan. Kalau izinnya tidak bisa muncul, matikan dulu tombol atau aplikasi yang melayang di layar'
      : 'Notifikasi belum diizinkan. Kamu bisa mengubahnya di pengaturan browser', 5000);
    drawCircle();
    return;
  }
  try {
    const key = _nudge.key || (await callSender({ action: 'key' })).key;
    await navigator.serviceWorker.register('/sw.js');
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription()
      || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
    await savePush(subscription);
    showToast('Notifikasi sudah menyala');
  } catch (e) {
    console.warn('Notifikasi gagal dinyalakan:', e);
    showToast('Belum berhasil. Cek koneksi, lalu coba lagi', 3500);
  }
  drawCircle();
}

// Dipanggil sebelum keluar akun, supaya pesan untuk akun ini tidak muncul di HP orang lain
async function forgetPush() {
  if (!canPush()) return;
  const work = (async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;
    await Promise.allSettled([sbClient.rpc('push_forget', { p_endpoint: subscription.endpoint }), subscription.unsubscribe()]);
  })().catch(() => {});
  await Promise.race([work, new Promise(done => setTimeout(done, 2500))]);
}

// ── Tampilan di tab Teman ──
const nudgeKind = m => m.read ? 'apresiasi' : 'ingat';
function nudgeButton(m) {
  const info = _nudge?.members[m.id];
  if (!info?.allow || m.paused) return '';
  if (info.sent.includes(nudgeKind(m))) return '<em class="nudge-sent">Terkirim</em>';
  return `<button class="nudge-btn${m.read ? ' soft' : ''}" data-circle="nudge" data-to="${m.id}" aria-label="${m.read ? 'Apresiasi' : 'Ingatkan'} ${escapeHtml(m.name)}">${m.read ? 'Apresiasi' : 'Ingatkan'}</button>`;
}

// Kartu ucapan: emas untuk apresiasi, hijau malam untuk pengingat
const cardStar = `<svg class="card-star" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width=".5"><polygon points="${STAR_POINTS}"/><polygon points="${STAR_POINTS}" transform="rotate(22.5 12 12) translate(2 2) scale(.833)"/><polygon points="${STAR_POINTS}" transform="translate(4.5 4.5) scale(.625)"/></svg>`;
const nudgeCard = (kind, content, extra = '') => `<div class="nudge-card ${kind}${extra}">${cardStar}<div class="card-lantern">${lanternSvg(kind === 'apresiasi')}</div>${content}</div>`;

// Apresiasi lebih dulu, lalu pengingat. Lebih dari satu = digeser.
function receivedNudges() {
  const list = _nudge ? [..._nudge.received].sort((a, b) => a.kind.localeCompare(b.kind)) : [];
  if (!list.length) return '';
  return `<section><div class="detail-target"><h3>Pesan hari ini</h3>${list.length > 1 ? `<small>${list.length} pesan</small>` : ''}</div>
    <div class="nudge-cards"${list.length > 1 ? ' tabindex="0" role="group" aria-label="Pesan hari ini, bisa digeser"' : ''}>${list.map(n =>
      nudgeCard(n.kind, `<b${n.message.length > 45 ? ' class="long"' : ''}>${escapeHtml(n.message)}</b><small>${n.kind === 'apresiasi' ? 'Apresiasi' : 'Pengingat'} dari ${escapeHtml(n.name)}</small>`)).join('')}</div></section>`;
}

function pushOffer() {
  if (!_nudge?.allow) return '';
  const status = pushStatus();
  if (!['ask', 'install'].includes(status) || localStorage.getItem(NUDGE_LATER)) return '';
  return `<section class="push-offer"><h3>Mau diingatkan teman?</h3><p>Nyalakan notifikasi, supaya pesannya langsung muncul di HP kamu.</p>
    <div><button class="btn-secondary" data-circle="push-later">Nanti</button><button class="btn-primary" data-circle="${status === 'ask' ? 'push-on' : 'push-how'}">${status === 'ask' ? 'Nyalakan' : 'Lihat caranya'}</button></div></section>`;
}

// Kalau belum murojaah dan ada yang mengingatkan, kartu Beranda ikut memberi tahu
function reminderNote() {
  const from = (_nudge?.received || []).filter(n => n.kind === 'ingat').map(n => escapeHtml(n.name));
  if (!from.length || circleMe().read) return '';
  return `${from[0]}${from.length > 1 ? ` dan ${from.length - 1} teman lain` : ''} mengingatkanmu murojaah`;
}

// ── Lembar ──
function openNudgeSheet(id) {
  const member = _circle.members.find(m => m.id === id);
  const kind = nudgeKind(member), byPush = _nudge.members[id].push;
  const texts = NUDGE_TEXTS[kind], name = escapeHtml(member.name);
  openPickSheet({
    title: `${kind === 'ingat' ? 'Ingatkan' : 'Apresiasi'} ${name}`,
    note: `${name} ${kind === 'ingat' ? 'belum' : 'sudah'} murojaah hari ini. ${byPush ? 'Pesanmu muncul sebagai notifikasi di HP-nya.' : 'Notifikasinya mati, jadi pesan baru terlihat saat aplikasinya dibuka.'}`,
    body: nudgeCard(kind, `<textarea id="nudge-message" maxlength="100" aria-label="Isi pesan" placeholder="Tulis pesanmu di sini">${texts[0]}</textarea><small>Dari ${escapeHtml(circleMe().name)} untuk ${name}</small>`, ' writing')
      + `<div class="nudge-texts" role="group" aria-label="Pilih pesan"><button data-own>${icon('edit', 18)}Tulis sendiri</button>${texts.map((t, i) => `<button data-text="${i}">${t}</button>`).join('')}</div>`,
    footer: '<button class="btn-primary" data-send>Kirim</button><a class="btn-secondary" data-wa target="_blank" rel="noopener">Kirim lewat WhatsApp</a>',
    onClick: async (d, button) => {
      if ('send' in d) {
        if (!needField('nudge-message', 'Tulis pesannya dulu')) return;
        await whileBusy(button, () => sendNudge(member, kind, fieldValue('nudge-message')));
        return;
      }
      box.value = 'text' in d ? texts[d.text] : '';
      drawChoice();
      if ('own' in d) box.focus();
    },
    onInput: drawChoice,
  });
  const box = document.getElementById('nudge-message');
  const link = document.querySelector('.pick-sheet [data-wa]');
  function drawChoice() {
    const picked = texts.indexOf(box.value);
    document.querySelectorAll('.nudge-texts button').forEach((b, i) => b.setAttribute('aria-pressed', i === picked + 1));
    link.href = `https://wa.me/?text=${encodeURIComponent(`${box.value.trim()}\n${location.origin}`)}`;
  }
  drawChoice();
  link.addEventListener('click', e => {
    if (!needField('nudge-message', 'Tulis pesannya dulu')) return e.preventDefault();
    // Lembarnya diganti setelah WhatsApp terbuka: tautan yang sudah hilang tidak jadi dibuka
    const message = fieldValue('nudge-message');
    setTimeout(() => openWhatsAppCheck(member, kind, message, link.href));
  });
}

// Web tidak bisa tahu pesannya jadi dikirim di WhatsApp atau tidak, jadi pengirimnya yang memastikan.
// Selama belum dijawab "Sudah terkirim", tidak ada yang dicatat.
function openWhatsAppCheck(member, kind, message, href) {
  const name = escapeHtml(member.name);
  openPickSheet({
    title: 'Pesannya sudah terkirim?',
    note: `Kalau tadi belum jadi, kirim lagi ke ${name}.`,
    body: nudgeCard(kind, `<b${message.length > 45 ? ' class="long"' : ''}>${escapeHtml(message)}</b><small>Dari ${escapeHtml(circleMe().name)} untuk ${name}</small>`, ' writing'),
    footer: `<button class="btn-primary" data-sent>Sudah terkirim</button><a class="btn-secondary" href="${escapeHtml(href)}" target="_blank" rel="noopener">Kirim lagi</a>`,
    onClick: (d, button) => { if ('sent' in d) whileBusy(button, () => sendNudge(member, kind, message, true)); },
  });
}

// Pesannya juga dicatat di aplikasi, jadi temannya tetap melihat saat membuka aplikasinya
async function sendNudge(member, kind, message, byWhatsApp = false) {
  try {
    const { recorded, pushed } = await callSender({ members: [member.id], kind, message, today: localDateStr() });
    if (recorded && !byWhatsApp) await flyCard();
    closePickSheet();
    if (byWhatsApp) showToast(recorded ? `Tercatat terkirim ke ${member.name}` : `Tidak dicatat. ${member.name} baru saja murojaah atau sudah kamu kirimi`);
    else showToast(!recorded ? `Tidak terkirim. ${member.name} baru saja murojaah atau sudah kamu kirimi` : pushed ? `Terkirim ke ${member.name}` : `${member.name} akan melihatnya saat membuka aplikasi`);
  } catch (e) {
    console.warn('Pesan gagal terkirim:', e);
    showToast(`Belum ${byWhatsApp ? 'tercatat' : 'terkirim'}. Cek koneksi, lalu coba lagi`, 3500);
  }
  loadCircle();
}

// Kartunya terbang dulu, baru lembarnya ditutup
async function flyCard() {
  const card = document.querySelector('.nudge-card.writing');
  if (!card || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  card.classList.add('sent');
  await new Promise(done => setTimeout(done, 450));
}

function openInstallSheet() {
  openPickSheet({
    title: 'Notifikasi di iPhone', note: 'iPhone hanya mengizinkan notifikasi dari ikon di Layar Utama.',
    body: `<ol class="install-steps"><li><span>Ketuk tombol <b>Bagikan</b> di browser</span></li><li><span>Pilih <b>Tambah ke Layar Utama</b></span></li><li><span>Buka SmartMurojaah dari ikonnya, lalu masuk lagi</span></li><li><span>Buka tab Teman dan ketuk <b>Nyalakan</b></span></li></ol>`,
    footer: '<button class="btn-primary" data-ok>Mengerti</button>',
    onClick: closePickSheet,
  });
}

// Tetap bisa dinyalakan dari "Atur lingkaran" setelah memilih "Nanti"
function pushRow() {
  const status = pushStatus();
  if (!_nudge?.allow || !['ask', 'install'].includes(status)) return '';
  return `<button class="pick-row" data-push="${status}"><span><b>Nyalakan notifikasi</b><small>Pesan teman langsung muncul di HP ini</small></span>${icon('next', 18)}</button>`;
}
const allowNudgeRow = () => _nudge ? `<button class="switch-row" role="switch" aria-checked="${_nudge.allow}" data-allow><span><b>Boleh diingatkan</b><small>Teman bisa mengingatkan dan mengapresiasimu, masing-masing sekali sehari.</small></span><i aria-hidden="true"></i></button>${pushRow()}` : '';
async function toggleAllowNudge() {
  const on = !_nudge.allow;
  try {
    await callCircle('nudge_allow', { p_on: on });
    closePickSheet();
    showToast(on ? 'Teman bisa mengingatkanmu lagi' : 'Teman tidak bisa mengingatkanmu');
    await loadNudges();
  } catch (e) { showToast('Belum berhasil. Cek koneksi, lalu coba lagi', 3500); }
}

const nudgeActions = {
  nudge: button => openNudgeSheet(button.dataset.to),
  'push-on': button => whileBusy(button, turnOnPush),
  'push-how': openInstallSheet,
  'push-later': () => { localStorage.setItem(NUDGE_LATER, '1'); drawCircle(); },
};

// ── Dibuka dari notifikasi ──
const openedWith = new URLSearchParams(location.search).get('buka'); // teman | simak (kartunya sudah ada di Beranda)
let _openCircleLater = openedWith === 'teman';
if (openedWith) history.replaceState(history.state, '', location.pathname + location.hash);
function openFromNotification() {
  if (!_openCircleLater || !_circle) return;
  _openCircleLater = false;
  openCircle();
}
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => {
  if (e.data === 'buka-simak') { // jangan menutup setoran atau simakan yang sedang jalan
    if (!document.querySelector('.night-screen.open')) navTo('beranda');
    loadReviews(); // simak.js
    return;
  }
  if (e.data !== 'buka-teman' || !_circle) return;
  closePickSheet();
  openCircle();
  loadCircle();
});
