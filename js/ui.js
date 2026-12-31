// ════════════════════════════════════════════════════════════
//  BAGIAN BERSAMA UNTUK HALAMAN: ikon, info surah, lembar pilihan, dan layar di atas halaman
//  Dimuat setelah app.js dan streak.js, sebelum file tiap halaman.
// ════════════════════════════════════════════════════════════
const ICONS = {
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  back: '<path d="m15 5-7 7 7 7"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/>',
  play: '<path d="M8 5v14l11-7z" fill="currentColor"/>',
  pause: '<path d="M8 6v12M16 6v12" stroke-width="4"/>',
  previous: '<path d="m18 6-8 6 8 6z" fill="currentColor"/><path d="M6 6v12"/>',
  following: '<path d="m6 6 8 6-8 6z" fill="currentColor"/><path d="M18 6v12"/>',
  skip: '<path d="m5 5 9 7-9 7zM19 5v14"/>',
  sound: '<path d="M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 6a9 9 0 0 1 0 12"/>',
  restart: '<path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.500M4 4v4.500h4.500"/>',
  hint: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 1 3.5 10.9V15h-7v-1.1A6 6 0 0 1 12 3z"/>',
  show: '<path d="M2 12s3.600-7 10-7 10 7 10 7-3.600 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  hide: '<path d="M3 3l18 18M10 5.200A9.500 9.500 0 0 1 12 5c6.400 0 10 7 10 7a17 17 0 0 1-3 3.800M6.500 6.700A17 17 0 0 0 2 12s3.600 7 10 7a9.600 9.600 0 0 0 5-1.400"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13M10 11v5M14 11v5"/>',
  page: '<rect x="4.500" y="3" width="15" height="18" rx="2.500"/><path d="M8.500 8h7M8.500 12h7M8.500 16h4"/>',
  alert: '<path d="M12 6v8M12 18v.1"/>',
};
const icon = (name, size = 22) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;

// ── Info surah dan ayat ──
const surahMeta = n => JUZ_SURAHS[n] || SURAHS[n];
const surahName = n => surahMeta(n)?.name || `Surah ${n}`;
const surahLength = n => { const m = surahMeta(n); return m ? (m.ayahs ? m.ayahs.length : m.ayahCount) : 0; };
const hafalanEntry = n => getHafalankuData().find(h => h.surahNum === n);

// [1,2,3,5] → "1–3, 5"
function ayahRanges(list) {
  const out = [];
  [...list].sort((a, b) => a - b).forEach(n => {
    const last = out[out.length - 1];
    if (last && n === last[1] + 1) last[1] = n; else out.push([n, n]);
  });
  return out.map(([a, b]) => a === b ? a : `${a}–${b}`).join(', ');
}
const daysSince = date => Math.round((new Date(localDateStr() + 'T12:00') - new Date(date.slice(0, 10) + 'T12:00')) / 864e5);
function relativeDay(date) {
  const n = daysSince(date);
  return n < 1 ? 'hari ini' : n === 1 ? 'kemarin' : `${n} hari lalu`;
}
const matchesSearch = (n, query) => `${n}. ${surahName(n)}`.toLowerCase().includes(query.toLowerCase().trim());
const searchBox = query => `<input class="search-box" type="search" placeholder="Cari nama atau nomor surah" aria-label="Cari surah" value="${escapeHtml(query)}">`;
const noResult = text => `<p class="page-note empty">${text}</p>`;

// Gambar ulang isi elemen tanpa kehilangan fokus keyboard
function redraw(root, html) {
  const active = root.contains(document.activeElement) ? document.activeElement : null;
  const key = active && [...active.attributes].find(a => a.name.startsWith('data-'));
  root.innerHTML = html;
  if (key) root.querySelector(`[${key.name}="${CSS.escape(key.value)}"]`)?.focus({ preventScroll: true });
}

// ── Layar di atas halaman (detail, sesi, pemutar) ──
// Punya catatan riwayat sendiri, supaya tombol kembali di HP menutup layarnya, bukan pindah halaman.
function pushLayer() { history.pushState({ page: currentPage, layer: true }, '', '#' + currentPage); }
function closeLayer() {
  if (history.state?.layer) history.back(); // popstate memanggil navTo, yang menutup layarnya
  else navTo(currentPage);
}

// ── Lembar pilihan dari bawah ──
let _sheet = null;
// onClick(data, tombol), onInput(input), dan onClose() opsional; tall = setinggi hampir satu layar
function openPickSheet({ title, note = '', body, footer = '', tall = false, onClick, onInput, onClose }) {
  const el = document.getElementById('pick-sheet');
  if (!_sheet) _sheet = { returnFocus: document.activeElement };
  Object.assign(_sheet, { onClick, onInput, onClose });
  el.setAttribute('aria-label', title);
  el.innerHTML = `<div class="sheet-card${tall ? ' tall' : ''}"><div class="sheet-head"><div><h2>${title}</h2>${note ? `<p class="page-note">${note}</p>` : ''}</div><button class="icon-btn" data-close aria-label="Tutup">${icon('close')}</button></div><div class="sheet-body">${body}</div>${footer}</div>`;
  el.classList.add('open');
  el.querySelector('[data-close]').focus({ preventScroll: true });
}
function closePickSheet() {
  if (!_sheet) return;
  const { returnFocus, onClose } = _sheet;
  _sheet = null;
  document.getElementById('pick-sheet').classList.remove('open');
  if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
  onClose?.();
}
document.getElementById('pick-sheet').addEventListener('click', e => {
  if (e.target.id === 'pick-sheet') return closePickSheet();
  const button = e.target.closest('button');
  if (!button) return;
  if ('close' in button.dataset) closePickSheet();
  else _sheet?.onClick?.(button.dataset, button);
});
document.getElementById('pick-sheet').addEventListener('input', e => _sheet?.onInput?.(e.target));
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || document.querySelector('.modal-backdrop.open')) return;
  if (_sheet) closePickSheet();
  else if (document.querySelector('.streak-screen.open')) return; // diurus streak.js
  else if (document.querySelector('.night-screen.open')) closeLayer();
});

// ── Layar malam satu layar penuh (pemutar audio, sesi murojaah, soal sambung ayat) ──
let _nightClose = null;
// onClose dipanggil saat layarnya ditutup dengan cara apa pun: tombol, Esc, tombol kembali, pindah halaman
// Kalau masih ada layar lain yang terbuka, layarnya diganti tanpa menambah riwayat
function openNightScreen(id, onClose) {
  const swap = !!document.querySelector('.night-screen.open');
  if (swap) closeNightScreens();
  document.getElementById(id).classList.add('open');
  _nightClose = onClose;
  if (!swap) pushLayer();
}
function closeNightScreens() {
  const open = document.querySelector('.night-screen.open');
  if (!open) return;
  open.classList.remove('open');
  open.innerHTML = '';
  const onClose = _nightClose;
  _nightClose = null;
  onClose?.();
}
// Tab tidak boleh keluar dari layar yang sedang menutupi halaman
document.addEventListener('keydown', e => {
  if (e.key !== 'Tab' || document.querySelector('.modal-backdrop.open')) return;
  const root = document.querySelector('.pick-sheet.open') || (document.querySelector('.streak-screen.open') ? null : document.querySelector('.night-screen.open'));
  if (!root) return;
  const items = [...root.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea, a[href]')].filter(el => el.offsetParent && !el.closest('[inert]'));
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1], inside = items.includes(document.activeElement);
  if (e.shiftKey && (!inside || document.activeElement === first)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (!inside || document.activeElement === last)) { e.preventDefault(); first.focus(); }
});

// Teks ayat; tanda waqaf tidak boleh pindah baris dari katanya
const ayahText = ayah => ayah.words.map(w => escapeHtml(w).replace(/ /g, '\u00A0')).join(' ');
const ayahSize = ayah => { const n = ayah.words.join(' ').length; return n > 240 ? ' longest' : n > 80 ? ' long' : ''; };

// Baris pilihan besar di dalam lembar
const choiceRow = (data, art, title, note = '') => `<button class="choice-row" ${data}><i>${icon(art, 24)}</i><span><b>${title}</b>${note ? `<small>${note}</small>` : ''}</span></button>`;

// ── Pilih satu surah dari lembar ──
function openSurahSheet(current, onPick) {
  const mine = new Set(getHafalankuData().map(h => h.surahNum));
  const all = getAllSurahList().map(s => s.num);
  const row = n => `<button class="pick-row" data-surah="${n}" aria-pressed="${n === current}"><span><b>${n}. ${surahName(n)}</b><small>${surahLength(n)} ayat</small></span>${n === current ? icon('check', 20) : ''}</button>`;
  const group = (title, list) => list.length ? `<h3>${title}</h3>${list.map(row).join('')}` : '';
  const list = query => {
    const found = all.filter(n => matchesSearch(n, query));
    return group('Dari hafalanku', found.filter(n => mine.has(n))) + group(mine.size ? 'Surah lain' : 'Semua surah', found.filter(n => !mine.has(n))) || noResult('Surah tidak ditemukan.');
  };
  openPickSheet({
    title: 'Pilih surah', tall: true,
    body: `${searchBox('')}<div data-list>${list('')}</div>`,
    onInput: input => { document.querySelector('#pick-sheet [data-list]').innerHTML = list(input.value); },
    onClick: d => { closePickSheet(); onPick(+d.surah); },
  });
}

// Garis fokus hanya untuk pemakai keyboard, bukan setelah ketukan atau klik
addEventListener('pointerdown', () => document.documentElement.classList.add('by-touch'), true);
addEventListener('keydown', () => document.documentElement.classList.remove('by-touch'), true);
