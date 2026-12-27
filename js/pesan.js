// ════════════════════════════════════════════════════════════
//  PESAN DARI TEMAN: pengingat dan apresiasi menunggu sampai dibuka, lalu tersimpan
//  Kartu di Beranda, bagian di tab Teman, daftar semua pesan, dan satu pesan satu layar yang bisa digeser.
//  Isinya dari nudge_state (pengingat.js); server: supabase/pengingat.sql
// ════════════════════════════════════════════════════════════
const SECTION_MESSAGES = 5; // yang terlihat di tab Teman; sisanya di "Lihat semua"
const messageRoot = document.getElementById('friend-messages');

const seenMessages = new Set(); // sudah dibuka di perangkat ini, walau server belum mencatatnya
let messageView = null;         // layar yang terbuka: { from: 'beranda' | 'circle' | 'all', list, index }; tanpa list = daftarnya
let _openMessagesLater = false; // dibuka dari notifikasi, menunggu pesannya dimuat

// Terbaru dulu. Tanpa inbox (SQL-nya belum dijalankan ulang), hanya pesan hari ini.
const messageInbox = () => _nudge?.inbox || (_nudge?.received || []).map((n, i) => ({ ...n, id: 'hari-ini-' + i, day: localDateStr(), read: true }));
const isUnread = n => !n.read && !seenMessages.has(n.id);
// Apresiasi lebih dulu; pengingat paling akhir, supaya habis dibaca langsung bisa mulai
const unreadMessages = () => messageInbox().filter(isUnread).sort((a, b) => a.kind.localeCompare(b.kind));
const messageDay = n => daysSince(n.day) < 7 ? relativeDay(n.day)
  : new Date(n.day + 'T12:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', ...(n.day.slice(0, 4) !== localDateStr().slice(0, 4) && { year: 'numeric' }) });
const capital = text => text[0].toUpperCase() + text.slice(1);

// ── Tanda sudah dibuka ──
function markSeen(message) {
  if (!isUnread(message)) return;
  seenMessages.add(message.id);
  saveSeenMessages();
}
// Yang gagal tercatat dicoba lagi setiap pesan dimuat ulang
async function saveSeenMessages() {
  const list = messageInbox().filter(n => !n.read && seenMessages.has(n.id));
  if (!list.length) return;
  try {
    await callCircle('nudge_read', { p_ids: list.map(n => n.id) });
    list.forEach(n => { n.read = true; });
  } catch (e) { console.warn('Pesan belum tercatat dibuka:', e); }
}

// Dipanggil setelah pesan selesai dimuat
function nudgesLoaded() {
  saveSeenMessages();
  if (!_openMessagesLater) return;
  _openMessagesLater = false;
  const list = unreadMessages();
  if (list.length && _circleTab && document.getElementById('streak-detail').classList.contains('open') && !_sheet) openMessage('circle', list, 0, true);
}
function openMessagesSoon() { _openMessagesLater = true; }

// ── Kartu di Beranda ──
function renderMessageCard() {
  const list = unreadMessages();
  let html = '';
  if (list.length) {
    const names = [...new Set(list.map(n => n.name))], who = names.length > 1 ? `${names.length} teman` : escapeHtml(names[0]);
    const praise = list[0].kind === 'apresiasi', mixed = praise && list.at(-1).kind === 'ingat';
    const title = mixed ? `${list.length} pesan dari ${names.length > 1 ? 'temanmu' : who}` : `${who} ${praise ? 'mengapresiasimu' : 'mengingatkanmu'}`;
    const latest = list.reduce((a, b) => a.day > b.day ? a : b);
    html = `<section class="circle-card message-card"><button data-messages="new"><i class="message-mark${praise ? '' : ' ingat'}">${lanternSvg(praise)}</i><span><b>${title}</b><small>${capital(messageDay(latest))}</small></span><em>Buka</em></button></section>`;
  }
  redraw(document.getElementById('message-card'), html);
}

// ── Kartu kecil di tab Teman dan daftar semua pesan ──
const messageCard = n => `<button class="nudge-card ${n.kind}" data-message="${n.id}">${cardStar}<span class="card-lantern">${lanternSvg(n.kind === 'apresiasi')}</span><b${n.message.length > 45 ? ' class="long"' : ''}>${escapeHtml(n.message)}</b><small>${escapeHtml(n.name)}, ${messageDay(n)}</small></button>`;
function messageSection() {
  const list = messageInbox();
  if (!list.length) return '';
  return `<section><div class="detail-target"><h3>Pesan dari teman</h3>${list.length > 1 ? '<button class="message-all" data-messages="all">Lihat semua</button>' : ''}</div>
    <div class="nudge-cards" role="group" aria-label="Pesan dari teman">${list.slice(0, SECTION_MESSAGES).map(messageCard).join('')}</div></section>`;
}
// Return true kalau yang diketuk milik fitur ini
function runMessageAction(target) {
  const d = target.closest('[data-message], [data-messages]')?.dataset;
  if (!d) return false;
  if (d.messages === 'new') openMessage('beranda', unreadMessages(), 0, true);
  else if (d.messages) openAllMessages();
  else {
    const list = messageInbox();
    openMessage(messageView ? 'all' : 'circle', list, list.findIndex(n => n.id === d.message));
  }
  return true;
}

// ── Layar: semua pesan, atau satu pesan yang bisa digeser ──
function openMessageScreen(view) {
  if (messageRoot.classList.contains('open')) { messageView = view; return; } // dari daftar ke satu pesan: layarnya sama
  const detail = document.getElementById('streak-detail'), surah = hkDetailSurah;
  const place = detail.classList.contains('open') && { top: detail.scrollTop, left: detail.querySelector('.nudge-cards')?.scrollLeft };
  closeNightScreens(); // tab Teman bisa dibuka dari notifikasi di tengah sesi lain
  closeStreakScreens(false);
  messageView = { ...view, place };
  openNightScreen('friend-messages', () => leaveMessages(surah));
}
// Kembali ke tempat asalnya, juga lewat tombol kembali di HP
function leaveMessages(surah) {
  const { from, list, index, place, leaving } = messageView;
  const shown = list?.[index]?.id;
  messageView = null;
  renderMessageCard();
  if (leaving || !currentUser) return;
  if (surah && currentPage === 'hafalanku') hkKeepDetail = surah;
  if (from === 'beranda') return showToast('Pesannya tersimpan di tab Teman');
  if (from === 'all') {
    openAllMessages(place);
    return focusMessage(messageRoot, shown);
  }
  openCircle();
  const el = document.getElementById('streak-detail'), track = el.querySelector('.nudge-cards');
  el.scrollTop = place?.top || 0;
  updateDetailHeader();
  if (track && place?.left) track.scrollLeft = place.left;
  if (shown) focusMessage(el, shown);
}
function focusMessage(root, id) {
  const card = root.querySelector(`[data-message="${CSS.escape(id)}"]`);
  card?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  card?.focus({ preventScroll: true });
}

function openAllMessages(place) {
  openMessageScreen({ from: 'circle' });
  if (place) messageView.place = place;
  messageRoot.innerHTML = `<div class="night-head"><button class="icon-btn" data-back aria-label="Kembali">${icon('back')}</button><b>Pesan dari teman</b></div><div class="message-list">${messageInbox().map(messageCard).join('')}</div>`;
  messageRoot.querySelector('[data-back]').focus({ preventScroll: true });
}

// fresh = pesan yang baru masuk, bukan dari riwayat
function openMessage(from, list, index, fresh = false) {
  if (index < 0 || !list.length) return;
  const place = messageView?.place;
  openMessageScreen({ from, list, index, fresh });
  if (place) messageView.place = place;
  messageRoot.innerHTML = `<div class="message-open"><div class="night-head"><button class="icon-btn" data-back aria-label="Tutup">${icon('close')}</button></div>
    <div class="message-stage"><div class="message-dots" role="status"></div><div class="message-track" tabindex="0" role="group" aria-label="Pesan dari teman${list.length > 1 ? ', bisa digeser' : ''}">${list.map(n =>
      `<article class="message-big ${n.kind}">${cardStar}<div class="message-lantern">${lanternSvg(n.kind === 'apresiasi')}</div><h2${n.message.length > 45 ? ' class="long"' : ''}>${escapeHtml(n.message)}</h2><p>${avatar(n.name)}<span><b>${escapeHtml(n.name)}</b><small>${capital(messageDay(n))}</small></span></p></article>`).join('')}</div></div>
    <div class="message-foot"><button class="btn-primary"></button></div></div>`;
  const track = messageRoot.querySelector('.message-track');
  track.scrollLeft = cardPosition(track, index);
  showMessage(index);
  track.addEventListener('scroll', () => {
    const at = nearestCard(track);
    if (messageView?.list && at !== messageView.index) showMessage(at);
  }, { passive: true });
  messageRoot.querySelector('[data-back]').focus({ preventScroll: true });
}
// Titik, tombol, dan tanda sudah dibuka mengikuti pesan yang sedang di tengah
function showMessage(index) {
  const { list, fresh } = messageView, message = list[index], count = list.length;
  messageView.index = index;
  messageRoot.querySelector('.message-dots').innerHTML = count < 2 ? ''
    : count > 5 ? `<b>${index + 1} dari ${count}</b>`
    : list.map((_, i) => `<i${i === index ? ' class="on"' : ''}></i>`).join('') + `<span class="sr-only">Pesan ${index + 1} dari ${count}</span>`;
  const start = fresh && message.kind === 'ingat' && !isActiveToday();
  const button = messageRoot.querySelector('.message-foot button');
  button.textContent = start ? 'Mulai murojaah' : 'Selesai';
  button.dataset.do = start ? 'start' : 'close';
  markSeen(message);
}
document.getElementById('message-card').addEventListener('click', e => runMessageAction(e.target));
messageRoot.addEventListener('click', e => {
  if (runMessageAction(e.target)) return;
  const button = e.target.closest('button');
  if (!button) {
    const card = e.target.closest('.message-big');
    if (card) goToCard(card.parentElement, [...card.parentElement.children].indexOf(card));
    return;
  }
  if (button.dataset.do !== 'start') return closeLayer();
  messageView.leaving = true;
  startMurojaah();
});
document.addEventListener('keydown', e => {
  const track = messageRoot.querySelector('.message-track');
  if (!track || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  goToCard(track, messageView.index + (e.key === 'ArrowRight' ? 1 : -1));
});

// ── Geser ──
// Sentuhan memakai geseran bawaan HP; mouse menarik kartunya lewat dragCards
function cardPosition(track, index) {
  const card = track.children[index];
  return track.classList.contains('message-track') ? card.offsetLeft - (track.clientWidth - card.offsetWidth) / 2 : card.offsetLeft - track.children[0].offsetLeft;
}
function nearestCard(track) {
  const gaps = [...track.children].map((_, i) => Math.abs(cardPosition(track, i) - track.scrollLeft));
  return gaps.indexOf(Math.min(...gaps));
}
function goToCard(track, index) {
  const at = Math.max(0, Math.min(track.children.length - 1, index));
  track.scrollTo({ left: cardPosition(track, at), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
function dragCards(root, selector) {
  let drag = null, dragged = false, snapTimer;
  root.addEventListener('pointerdown', e => {
    dragged = false;
    const track = e.target.closest(selector);
    if (track && e.pointerType === 'mouse' && !e.button) drag = { track, x: e.clientX, left: track.scrollLeft, index: nearestCard(track) };
  });
  root.addEventListener('pointermove', e => {
    if (!drag || (!dragged && Math.abs(e.clientX - drag.x) < 6)) return;
    if (!dragged) {
      dragged = true;
      clearTimeout(snapTimer);
      drag.track.setPointerCapture(e.pointerId);
      drag.track.style.scrollSnapType = 'none';
    }
    drag.track.scrollLeft = drag.left - (e.clientX - drag.x);
  });
  const drop = e => {
    if (!drag) return;
    const { track, x, index } = drag, moved = e.clientX - x;
    drag = null;
    if (!dragged) return;
    const near = nearestCard(track);
    goToCard(track, near !== index ? near : index + (moved < -40 ? 1 : moved > 40 ? -1 : 0));
    snapTimer = setTimeout(() => { track.style.scrollSnapType = ''; }, 500);
  };
  root.addEventListener('pointerup', drop);
  root.addEventListener('pointercancel', drop);
  // Setelah ditarik, kartunya tidak ikut terbuka. detail 0 = dari keyboard
  root.addEventListener('click', e => { if (dragged && e.detail) { dragged = false; e.stopImmediatePropagation(); } }, true);
}
dragCards(messageRoot, '.message-track');
dragCards(document.getElementById('streak-detail'), '.nudge-cards');
