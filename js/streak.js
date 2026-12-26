// ════════════════════════════════════════════════════════════
//  STREAK LENTERA
//  Lentera = streak hari ini, bintang = hari aktif.
//  Berisi: bagian atas Beranda, kartu target, layar apresiasi, dan detail streak.
//  Dimuat setelah app.js dan memakai data aktivitas dari sana.
// ════════════════════════════════════════════════════════════
const STREAK_TARGETS = [3, 7, 14, 30, 60, 100];
const DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

const STAR_POINTS = '12,1 15.21,4.24 19.78,4.22 19.76,8.79 23,12 19.76,15.21 19.78,19.78 15.21,19.76 12,23 8.79,19.76 4.22,19.78 4.24,15.21 1,12 4.24,8.79 4.22,4.22 8.79,4.24';
const STAR_SVG = `<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><polygon points="${STAR_POINTS}"/></svg>`;
const strokeIcon = (d, size = 22) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const ICON_BACK = 'M15 5l-7 7 7 7';
const ICON_NEXT = 'M9 5l7 7-7 7';

const FLAME_OUTER = 'M87 116c3 12 17 20 17 36 0 12-8 20-19 20s-19-8-19-19c0-14 15-21 21-37z';
const FLAME_INNER = 'M86 142c2 7 8 10 8 17s-4 11-9 11-9-4-9-10c0-8 7-10 10-18z';
const LANTERN_GLASS = 'M46 101h78l8 48-14 38H52l-14-38z';

function lanternSvg(lit) {
  const light = lit
    ? `<g class="lantern-light"><path d="${LANTERN_GLASS}" fill="#FFD978"/><path d="${FLAME_OUTER}" fill="#FF9600"/><path d="${FLAME_INNER}" fill="#FFF3C9"/></g>`
    : `<path d="${LANTERN_GLASS}" fill="#6F7A4C"/><g transform="translate(85 176) scale(.62) translate(-85 -172)"><path d="${FLAME_OUTER}" fill="#D98A2B"/><path d="${FLAME_INNER}" fill="#F3DFA6"/></g>`;
  return `<svg aria-hidden="true" viewBox="0 0 170 214"><path d="M85 0v46" stroke="#C99A3A" stroke-width="4"/><circle cx="85" cy="50" r="8" fill="none" stroke="#E9BC5A" stroke-width="5"/><path d="M85 56c22 8 36 20 40 36H45c4-16 18-28 40-36z" fill="#E9BC5A"/><rect x="38" y="90" width="94" height="11" rx="5.5" fill="#C99A3A"/>${light}<path d="M64 101l-6 48 9 38M106 101l6 48-9 38" fill="none" stroke="#C99A3A" stroke-width="4"/><rect x="44" y="185" width="82" height="13" rx="6.5" fill="#E9BC5A"/><rect x="62" y="198" width="46" height="9" rx="4.5" fill="#C99A3A"/></svg>`;
}
const lantern = lit => `<div class="lantern${lit ? '' : ' dim'}" aria-hidden="true">${lanternSvg(lit)}</div>`;
const starBadge = (n, on) => `<span class="star-badge${on ? ' on' : ''}" aria-hidden="true">${STAR_SVG}<b>${n}</b></span>`;

// Pencapaian: makin jauh targetnya, makin rumit anyaman bintangnya
function carvedBadge(n, on) {
  const level = n < 7 ? 0 : n < 30 ? 1 : n < 100 ? 2 : 3;
  const line = turn => `<polygon points="${STAR_POINTS}" transform="rotate(${turn} 12 12) translate(2 2) scale(.8333)" fill="none" stroke-width=".48"/>`;
  const dots = Array.from({ length: 8 }, (_, i) => `<circle cx="20.1" cy="12" r=".68" transform="rotate(${i * 45 + 22.5} 12 12)"/>`).join('');
  return `<span class="star-badge carved${on ? ' on' : ''}" aria-hidden="true"><svg viewBox="0 0 24 24"><polygon points="${STAR_POINTS}" fill="currentColor"/>
    <g class="carving">${level > 0 ? line(0) : ''}${level > 1 ? line(22.5) : ''}${level > 2 ? dots : ''}</g>${level ? '<circle class="badge-core" cx="12" cy="12" r="5.3"/>' : ''}</svg><b>${n}</b></span>`;
}

// ── Hitungan ──
const isActiveToday = () => getActivityDates().includes(localDateStr());
const nextTarget = n => STREAK_TARGETS.find(t => t > n);

function shiftDate(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return localDateStr(new Date(y, m - 1, d + days));
}

function longestStreak() {
  let best = 0, run = 0, prev = '';
  for (const date of [...new Set(getActivityDates())].sort()) {
    run = prev && shiftDate(prev, 1) === date ? run + 1 : 1;
    prev = date;
    best = Math.max(best, run);
  }
  return best;
}

// ── Potongan tampilan yang dipakai bersama ──
function weekRow(dates = getActivityDates(), label = 'aktif') {
  const active = new Set(dates);
  const today = localDateStr();
  const dow = new Date().getDay();
  const isOn = i => active.has(shiftDate(today, i - dow));
  const count = DAY_NAMES.filter((_, i) => isOn(i)).length;
  return `<div class="week-row" role="img" aria-label="Minggu ini ${label} ${count} hari">${DAY_NAMES.map((name, i) =>
    `<span class="${isOn(i) ? 'on ' : ''}${i === dow ? 'now' : ''}">${name}<i>${STAR_SVG}</i></span>`).join('')}</div>`;
}

const targetBar = (n, target) =>
  `<div class="target-bar" role="progressbar" aria-label="Menuju target ${target} hari" aria-valuemin="0" aria-valuemax="${target}" aria-valuenow="${n}"><i style="width:${n / target * 100}%"></i></div>`;

// ── Beranda ──
function setGreeting(firstName) {
  const el = document.getElementById('greeting-name');
  el.textContent = firstName ? 'Assalamualaikum, ' : 'Assalamualaikum';
  if (!firstName) return;
  const name = document.createElement('span');
  name.textContent = firstName;
  el.append(name);
}

function hafalanTotals() {
  let checked = 0, total = 0;
  const data = getHafalankuData();
  data.forEach(entry => {
    const meta = JUZ_SURAHS[entry.surahNum] || SURAHS[entry.surahNum];
    total += meta ? (meta.ayahs ? meta.ayahs.length : meta.ayahCount) : 0;
    checked += entry.checkedAyahs ? entry.checkedAyahs.length : 0;
  });
  return { surahs: data.length, checked, total };
}

function renderHomeHero() {
  const { streak } = calcActivityStreak();
  const lit = isActiveToday();
  const h = hafalanTotals();
  const status = lit ? 'Hari ini sudah aktif' : 'Hari ini belum aktif';
  const summary = h.surahs ? `${h.surahs} surah, total ${h.total} ayat` : 'Yuk mulai hafalan pertama';
  const stat = (action, label, value, title, note) =>
    `<button class="hero-stat" onclick="${action}" aria-label="${label}"><b>${value}</b><span>${title}${strokeIcon(ICON_NEXT, 15)}</span><small>${note}</small></button>`;
  document.getElementById('greeting-sub').textContent = lit ? 'MasyaAllah, kamu sudah murojaah hari ini.' : 'Semangat murojaah hari ini!';
  document.getElementById('home-hero').innerHTML = lantern(lit) +
    `<div class="hero-stats">${
      stat('openStreakDetail()', `${streak} hari streak, ${status}, lihat detail`, streak, 'Hari streak', status)}${
      stat("navTo('hafalanku')", `${h.checked} ayat dihafal, buka Hafalanku`, h.checked, 'Ayat dihafal', summary)}</div>`;
}

function renderTargetCard() {
  const { streak } = calcActivityStreak();
  const target = nextTarget(streak);
  const hour = new Date().getHours();
  const nudge = hour < 12 ? 'Mulai hari dengan murojaah!' : hour < 17 ? 'Belum aktif hari ini' : 'Hari hampir berakhir!';
  document.getElementById('target-card').innerHTML =
    `<button class="target-head" onclick="openStreakDetail()" aria-label="${target ? `Target ${target} hari, ${target - streak} hari lagi` : 'Semua target tercapai'}, lihat detail streak">${
      starBadge(target || STREAK_TARGETS.at(-1), !target)}<span><b>${target ? `Target ${target} hari` : 'Semua target tercapai'}</b><small>${
      target ? `${target - streak} hari lagi` : 'Masyaa Allah, istiqomahmu luar biasa'}</small></span>${strokeIcon(ICON_NEXT, 16)}</button>${
      target ? targetBar(streak, target) : ''}${
      isActiveToday() ? '' : `<div class="target-nudge"><span><b>${nudge}</b>Baca 1 ayat dari hafalan hari ini.</span><button onclick="startMurojaah()">Mulai</button></div>`}`;
}

function startMurojaah() { navTo('hafalan'); }

// ── Layar penuh: buka, tutup, dan fokus ──
let _streakReturnFocus = null;

function openStreakScreen(el) {
  if (!document.querySelector('.streak-screen.open')) _streakReturnFocus = document.activeElement;
  document.querySelectorAll('.streak-screen.open').forEach(s => { if (s !== el) s.classList.remove('open'); });
  el.classList.add('open');
}

function closeStreakScreens(restoreFocus = true) {
  const open = document.querySelectorAll('.streak-screen.open');
  if (!open.length) return;
  open.forEach(s => s.classList.remove('open'));
  if (restoreFocus && _streakReturnFocus?.isConnected) _streakReturnFocus.focus({ preventScroll: true });
  _streakReturnFocus = null;
}

document.addEventListener('keydown', e => {
  const screen = document.querySelector('.streak-screen.open');
  if (!screen || document.querySelector('.pick-sheet.open')) return; // lembar di atasnya diurus ui.js
  if (e.key === 'Escape') { closeStreakScreens(); return; }
  if (e.key !== 'Tab') return;
  const buttons = [...screen.querySelectorAll('button:not([disabled]), input')];
  const first = buttons[0], last = buttons[buttons.length - 1];
  const inside = buttons.includes(document.activeElement);
  if (e.shiftKey && (!inside || document.activeElement === first)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (!inside || document.activeElement === last)) { e.preventDefault(); first.focus(); }
});

// ── Layar apresiasi: sekali sehari, setelah kegiatan yang menambah streak ──
let _celebrationPending = false;
let _celebrationTimer = null;

// Dipanggil saat hari ini baru tercatat aktif
function queueCelebration() { _celebrationPending = true; }

// Dipanggil saat kegiatannya selesai, supaya bacaan tidak terpotong.
// Return true kalau layarnya muncul.
function celebrateIfPending(title, note = '') {
  if (!_celebrationPending || !isActiveToday()) return false;
  _celebrationPending = false;
  const { streak } = calcActivityStreak();
  const reached = STREAK_TARGETS.includes(streak);
  const target = nextTarget(streak);
  const message = reached ? 'Masyaa Allah! Pelan-pelan jadi kebiasaan.'
    : streak === 1 ? 'Langkah pertama sudah jalan. Besok kita lanjut lagi, ya.'
    : target ? `${target - streak} hari lagi menuju target ${target} hari.`
    : 'Masyaa Allah, istiqomahmu luar biasa.';
  const confetti = reached ? Array.from({ length: 26 }, (_, i) =>
    `<i class="confetti" aria-hidden="true" style="left:${(i * 37) % 100}%;background:${['#FFD15C', '#FFF3C9', '#7FD6A6', '#E9BC5A'][i % 4]};--r:${(i % 2 ? 1 : -1) * (300 + i * 20)}deg;animation-delay:${.7 + (i % 9) * .13}s"></i>`).join('') : '';

  const el = document.getElementById('streak-done');
  el.innerHTML = `${confetti}<div class="done-body">${lantern(true)}
    <div class="done-num rise-1"><span aria-hidden="true">${streak - 1}</span><span class="sr-only">${streak}</span></div>
    <div class="done-unit rise-1">hari streak</div>${weekRow()}
    ${reached ? `<div class="done-target rise-3">${starBadge(streak, true)} Target ${streak} hari tercapai</div>` : ''}
    <p class="done-message rise-3">${message}</p>
    <div class="done-circle rise-3" data-circle-note hidden></div>
    <p class="done-note rise-4">${escapeHtml(title)}.${note ? ' ' + escapeHtml(note) : ''}</p></div>
    <div class="done-actions rise-4"><button class="btn-primary" onclick="closeStreakScreens()">Lanjut</button><button class="btn-secondary" onclick="openStreakDetail()">Lihat streak</button></div>`;
  drawCircleNote(); // teman.js
  openStreakScreen(el);
  el.scrollTop = 0;
  el.querySelector('.btn-primary').focus({ preventScroll: true });

  const num = el.querySelector('.done-num span');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  clearTimeout(_celebrationTimer);
  _celebrationTimer = setTimeout(() => {
    num.textContent = streak;
    if (!calm) num.animate?.([{ transform: 'scale(.6)' }, { transform: 'scale(1.15)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
  }, calm ? 0 : 1500);
  return true;
}

// ── Detail streak ──
let _detailMonth = 0; // 0 = bulan ini, -1 = bulan lalu, dst.

function monthStart(offset) {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + offset, 1);
}

function detailCalendar() {
  const first = monthStart(_detailMonth);
  const active = new Set(getActivityDates());
  const today = localDateStr();
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  let cells = '<span></span>'.repeat(first.getDay());
  for (let d = 1; d <= days; d++) {
    const date = localDateStr(new Date(first.getFullYear(), first.getMonth(), d));
    cells += `<span class="${active.has(date) ? 'on ' : ''}${date === today ? 'today' : ''}">${d}</span>`;
  }
  return `<div class="detail-cal-head"><h3>${first.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}</h3>
    <button data-month="-1" onclick="moveDetailMonth(-1)" aria-label="Bulan sebelumnya">${strokeIcon(ICON_BACK)}</button>
    <button data-month="1" onclick="moveDetailMonth(1)" aria-label="Bulan berikutnya"${_detailMonth >= 0 ? ' disabled' : ''}>${strokeIcon(ICON_NEXT)}</button></div>
    <div class="detail-cal">${DAY_NAMES.map(d => `<small>${d}</small>`).join('')}${cells}</div>`;
}

function moveDetailMonth(delta) {
  _detailMonth = Math.min(0, _detailMonth + delta);
  document.getElementById('detail-calendar').innerHTML = detailCalendar();
  document.querySelector(`#detail-calendar [data-month="${delta}"]:not([disabled])`)?.focus({ preventScroll: true });
}

function openStreakDetail() {
  _circleTab = false; // teman.js
  _detailMonth = 0;
  const { streak } = calcActivityStreak();
  const lit = isActiveToday();
  const best = longestStreak();
  const target = nextTarget(streak);
  const month = localDateStr().slice(0, 7);
  const activeThisMonth = new Set(getActivityDates().filter(d => d.startsWith(month))).size;

  const el = document.getElementById('streak-detail');
  el.innerHTML = `
    <div class="detail-head"><button onclick="closeStreakScreens()" aria-label="Kembali">${strokeIcon(ICON_BACK)}</button><span class="detail-title">Streak kamu</span><span class="detail-title-short" aria-hidden="true">${streak} hari streak</span></div>
    ${streakTabs(false)}<div class="detail-hero"><div><div class="detail-num">${streak}</div><div class="detail-unit">hari streak</div><p>${lit ? 'Lentera hari ini sudah terang.' : 'Lentera hari ini masih redup.'}</p></div>${lantern(lit)}</div>
    <div class="detail-sheet">
      <section><div class="detail-target"><b>${target ? `Target ${target} hari` : 'Semua target tercapai'}</b>${target ? `<span>${target - streak} hari lagi</span>` : ''}</div>${target ? targetBar(streak, target) : ''}</section>
      ${lit ? '' : '<div class="detail-cta"><button class="btn-primary" onclick="startMurojaah()">Terangi dengan murojaah</button></div>'}
      <section class="detail-how"><h3>Cara menambah streak</h3><p>Minimal hafal atau murojaah 1 ayat setiap hari.</p>
        <ul><li><b>Murojaah</b><span>1 ayat selesai diulang hafalannya</span></li><li><b>Hafalanku</b><span>1 ayat selesai dihafal atau disetor</span></li><li><b>Sambung Ayat</b><span>1 soal dijawab</span></li></ul>
        <p>Streak akan hilang apabila 1 hari terlewat.</p></section>
      <section id="detail-calendar">${detailCalendar()}</section>
      <div class="detail-stats"><div><b>${activeThisMonth} hari</b><span>Aktif di bulan ini</span></div><div><b>${best} hari</b><span>Streak terpanjang</span></div></div>
      <section><h3>Pencapaian</h3><div class="detail-badges">${STREAK_TARGETS.map(t =>
        `<div>${carvedBadge(t, best >= t)}<b>${t} hari</b><small>${best >= t ? 'Tercapai' : 'Belum'}</small></div>`).join('')}</div></section>
    </div>`;
  openStreakScreen(el);
  el.scrollTop = 0;
  updateDetailHeader();
  el.focus({ preventScroll: true });
}

// Bagian malam memudar dan judulnya jadi ringkas saat lembar putih naik
function updateDetailHeader() {
  const el = document.getElementById('streak-detail');
  el.style.setProperty('--hero-opacity', Math.max(0, 1 - el.scrollTop / 130));
  el.classList.toggle('scrolled', el.scrollTop > 105);
}
document.getElementById('streak-detail').addEventListener('scroll', updateDetailHeader, { passive: true });

// ── Menu bawah: garis kecil yang bergeser ke menu aktif ──
function moveNavMarker() {
  const active = document.querySelector('.bottom-nav .nav-item.active');
  const marker = document.getElementById('nav-marker');
  marker.style.opacity = active ? 1 : 0;
  if (active) marker.style.transform = `translateX(${active.offsetLeft + active.offsetWidth / 2}px)`;
  // Posisi pertama langsung di tempatnya, setelah itu baru bergeser halus
  if (!marker.classList.contains('ready')) { void marker.offsetWidth; marker.classList.add('ready'); }
}
window.addEventListener('resize', moveNavMarker);
document.fonts?.ready.then(moveNavMarker);
