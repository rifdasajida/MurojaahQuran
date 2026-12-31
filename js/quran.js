// ════════════════════════════════════════════════════════════
//  HALAMAN AL-QUR'AN: mushaf 604 halaman dan terjemahan
//  Teksnya dari data/quran, susunan barisnya dari data/mushaf.json (Mushaf Madinah 1421 H, 15 baris).
//  Gambar halamannya (paintMushaf) dipakai juga oleh layar murojaah.
// ════════════════════════════════════════════════════════════
// Satu isi per halaman: [surah awal, ayat awal, [jumlah kata tiap baris], [baris yang diawali nomor ayat]].
// Baris berisi 0 kata = judul surah atau basmalah.
let MUSHAF = null;
const MUSHAF_PAGES = 604;
const JUZ_PAGES = [1, 22, 42, 62, 82, 102, 121, 142, 162, 182, 201, 222, 242, 262, 282, 302, 322, 342, 362, 382, 402, 422, 442, 462, 482, 502, 522, 542, 562, 582];
const juzOfPage = p => JUZ_PAGES.findLastIndex(start => start <= p) + 1;
const arabicNumber = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const hasBismillah = n => n !== 1 && n !== 9; // sebagai baris tersendiri di atas ayat pertama

async function loadMushaf() {
  for (let attempt = 0; !MUSHAF && attempt < 2; attempt++) {
    try {
      const res = await fetch('data/mushaf.json', { signal: AbortSignal.timeout?.(10000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      MUSHAF = await res.json();
    } catch (e) {
      console.warn('Gagal memuat susunan mushaf:', e.message);
      if (attempt) reportProblem('Mushaf gagal dimuat', e);
    }
  }
  return !!MUSHAF;
}
// Semua surah yang tampil di halaman ini. false = ada yang gagal dimuat.
async function loadMushafPage(p) {
  if (!await loadMushaf()) return false;
  const last = MUSHAF[p]?.[0] ?? 114, need = [];
  for (let n = MUSHAF[p - 1][0]; n <= last; n++) need.push(loadDynamicSurah(n));
  return (await Promise.all(need)).every(s => s?.ayahs?.length);
}
const pageOfAyah = (surah, ayah) => MUSHAF.findLastIndex(([s, a]) => s < surah || s === surah && a <= ayah) + 1;

// Isi tiap baris: { words }, { title: surah }, atau { bismillah: surah }
function mushafLines(p) {
  const [firstSurah, firstAyah, counts, numberFirst = []] = MUSHAF[p - 1];
  let surah = firstSurah, ayah = firstAyah, at = 0, last;
  const lines = counts.map((count, i) => {
    if (!count) return null;
    const words = [];
    if (numberFirst.includes(i)) { last.end = false; words.push({ surah: last.surah, ayah: last.ayah, end: true }); }
    while (count--) {
      const list = SURAHS[surah].ayahs[ayah - 1].words;
      words.push(last = { surah, ayah, at, text: list[at], end: at === list.length - 1 });
      if (++at < list.length) continue;
      at = 0;
      if (++ayah > SURAHS[surah].ayahs.length) { surah++; ayah = 1; }
    }
    return { words };
  });
  while (p > 2 && lines.length < 15) lines.push(null);
  return lines.map((line, i) => {
    if (line) return line;
    const next = lines.findIndex((l, j) => j > i && l), above = next < 0 ? MUSHAF[p][0] : lines[next].words[0].surah;
    return hasBismillah(above) && (next === i + 1 || i && !lines[i - 1]) ? { bismillah: above } : { title: above };
  });
}
const ayahMark = n => `<i${n > 99 ? ' class="wide"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="${STAR_POINTS}"/></svg>${arabicNumber(n)}</i>`;
const mushafWord = w => `<span class="q-a" data-of="${w.surah}:${w.ayah}"${w.text ? ` data-at="${w.at}"` : ''}>${w.text ? `<b>${ayahText({ words: [w.text] })}</b>` : ''}${w.end ? ayahMark(w.ayah) : ''}</span>`;
const mushafLine = l => l.words ? `<div class="ml"><span>${l.words.map(mushafWord).join(' ')}</span></div>`
  : l.bismillah ? `<div class="ml bis" data-surah="${l.bismillah}"><span>${ayahText(SURAHS[1].ayahs[0])}</span></div>`
  : `<div class="ml title" data-surah="${l.title}"><svg viewBox="0 0 340 36" preserveAspectRatio="none" aria-hidden="true"><path d="M14 2h312l12 16-12 16H14L2 18z"/><path d="M20 6h300l9 12-9 12H20l-9-12z"/></svg><em>سورة ${SURAH_ARABIC[l.title - 1]}</em></div>`;

let mushafFontReady = false;
const mushafFont = document.fonts.load('24px "LPMQ Isep Misbah"', '\u0628').catch(() => {}).then(() => { mushafFontReady = true; });
// Gambar satu halaman. prepare(halaman) dipanggil sebelum lebarnya diukur. dir: 1 = maju, -1 = mundur.
function paintMushaf(box, p, { dir = 0, prepare } = {}) {
  box.removeAttribute('aria-busy');
  box.innerHTML = `<div class="mp${p < 3 ? ' opening' : ''}" lang="ar" dir="rtl">${mushafLines(p).map(mushafLine).join('')}</div>`;
  box.scrollTop = 0;
  box.dataset.page = p;
  const page = box.firstChild;
  prepare?.(page);
  fitMushaf(box);
  if (!mushafFontReady) mushafFont.then(() => { if (page.isConnected) fitMushaf(box); });
  if (dir && !matchMedia('(prefers-reduced-motion: reduce)').matches) page.animate([{ transform: `translateX(${dir * -46}px)`, opacity: .2 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'ease-out' });
}
// Pembagian katanya sama dengan mushaf cetak. Baris terpanjang dirapatkan paling banyak 6%, yang lain direnggangkan supaya rata.
function fitMushaf(box) {
  const page = box.firstElementChild, width = page?.clientWidth;
  if (!width || !page.classList.contains('mp')) return;
  const lines = [...page.querySelectorAll('.ml:not(.title, .bis)')], opening = page.classList.contains('opening');
  lines.forEach(l => { l.classList.remove('full'); l.firstChild.style.transform = ''; });
  page.style.fontSize = '40px';
  const widths = lines.map(l => l.firstChild.offsetWidth), style = getComputedStyle(box);
  const byWidth = 40 * width / Math.max(...widths) / .94;
  const byHeight = (box.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) / page.children.length / 1.7;
  // Di layar pendek hurufnya dikecilkan sedikit saja; sisanya digeser
  const size = Math.min(byWidth, Math.max(byHeight, byWidth * .86), opening ? 26 : 99);
  page.style.fontSize = size + 'px';
  lines.forEach((l, i) => {
    const w = widths[i] * size / 40, closing = l.nextElementSibling !== lines[i + 1]; // baris terakhir sebuah surah boleh tidak penuh
    if (w > width) l.firstChild.style.transform = `scaleX(${width / w})`;
    else if (!opening && w > width * (closing ? .8 : .68)) l.classList.add('full');
  });
}
let _mushafWidth = innerWidth;
addEventListener('resize', () => {
  if (innerWidth === _mushafWidth) return; // di HP, bilah alamat yang muncul dan hilang juga mengirim resize
  _mushafWidth = innerWidth;
  document.querySelectorAll('.q-page').forEach(fitMushaf);
});
// Geser untuk membalik halaman. Mushaf dibaca dari kanan, jadi geser ke kanan = halaman berikutnya.
let _swipedAt = 0;
function onMushafSwipe(root, turn) {
  let x = null, y;
  root.addEventListener('pointerdown', e => { x = e.target.closest('.q-page') ? e.clientX : null; y = e.clientY; });
  root.addEventListener('pointercancel', () => { x = null; });
  root.addEventListener('pointerup', e => {
    if (x === null) return;
    const dx = e.clientX - x, dy = e.clientY - y;
    x = null;
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    _swipedAt = Date.now();
    turn(dx > 0 ? 1 : -1);
  });
  // Ketukan di ujung geseran bukan ketukan
  root.addEventListener('click', e => { if (Date.now() - _swipedAt < 350) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
}
const mushafPager = (p, first = 1, last = MUSHAF_PAGES) => `<button class="icon-btn" data-turn="1" aria-label="Halaman berikutnya"${p >= last ? ' disabled' : ''}>${icon('back')}</button><span aria-label="Halaman ${p}">${arabicNumber(p)}</span><button class="icon-btn" data-turn="-1" aria-label="Halaman sebelumnya"${p <= first ? ' disabled' : ''}>${icon('next')}</button>`;

// ── Halaman Al-Qur'an ──
const QURAN_KEY = 'murajaah_quran'; // { view, page, surah }: dibuka lagi di tempat terakhir
const QURAN_VIEWS = [['arti', 'Terjemahan', 'Per ayat, bahasa Indonesia'], ['mushaf', 'Mushaf', '15 baris per halaman']]; // yang pertama = tampilan awal
const quranRoot = document.getElementById('quran-root');
const quran = { view: QURAN_VIEWS[0][0], page: 1, surah: 1, ayah: 0, ...(() => { try { return JSON.parse(localStorage.getItem(QURAN_KEY)); } catch (e) { return null; } })() };
const rememberQuran = () => localStorage.setItem(QURAN_KEY, JSON.stringify({ view: quran.view, page: quran.page, surah: quran.surah }));

const quranHead = () => `<button class="q-name" data-pick><b>${surahName(quran.surah)}${icon('down', 18)}</b><small>${quran.view === 'mushaf' ? `Juz ${juzOfPage(quran.page)}, halaman ${quran.page}` : `${surahLength(quran.surah)} ayat`}${
  memorizedEntry(quran.surah) ? `<span class="q-mine">${icon('check', 13)}Hafalanku</span>` : ''}</small></button><button class="ghost-btn" data-view>${icon('page', 18)}Jenis layout</button>`;
// Dipanggil navTo
function showQuranPage() {
  const mushaf = quran.view === 'mushaf';
  quranRoot.className = `q${mushaf ? ' is-mushaf' : ''}`;
  quranRoot.innerHTML = `<div class="q-head">${quranHead()}</div>${mushaf
    ? `<div class="q-body"><div class="q-page" aria-busy="true"></div><div class="q-no">${mushafPager(quran.page)}</div></div>`
    : '<div class="q-body" aria-busy="true"></div>'}
    <div class="q-foot dock"><button class="btn-primary" data-murojaah>${icon('mic', 19)}Murojaah</button></div>`;
  if (mushaf) drawQuranPage(); else drawTranslation();
}
const quranFailed = text => `<div class="q-failed"><p>${text}</p><button class="btn-primary" data-retry>Coba lagi</button></div>`;
// surah diisi kalau halamannya dibuka lewat surah tertentu; kalau tidak, dipakai surah yang mulai di halaman ini
async function drawQuranPage(dir = 0) {
  const p = quran.page, here = () => currentPage === 'quran' && quran.view === 'mushaf' && quran.page === p;
  const loaded = await loadMushafPage(p), box = quranRoot.querySelector('.q-page');
  if (!here() || !box) return;
  if (!loaded) { box.removeAttribute('aria-busy'); box.innerHTML = quranFailed('Halaman ini belum bisa dimuat. Cek internetmu.'); return; }
  const words = mushafLines(p).flatMap(l => l.words || []);
  if (!words.some(w => w.surah === quran.surah)) quran.surah = (words.find(w => w.ayah === 1) || words[0]).surah;
  quranRoot.querySelector('.q-head').innerHTML = quranHead();
  paintMushaf(box, p, { dir });
  rememberQuran();
  [p + 1, p - 1].forEach(n => { if (n > 0 && n <= MUSHAF_PAGES) loadMushafPage(n); }); // supaya halaman sebelahnya langsung tampil
}
function turnQuran(step) {
  const p = quran.page + step;
  if (quran.view !== 'mushaf' || p < 1 || p > MUSHAF_PAGES) return;
  Object.assign(quran, { page: p, surah: 0 });
  quranRoot.querySelector('.q-no').innerHTML = mushafPager(p);
  drawQuranPage(step);
}
async function openQuran(surah, ayah = 1) {
  if (!await loadMushaf()) { showToast('Al-Qur\'an belum bisa dimuat. Cek internetmu, lalu coba lagi.'); return; }
  Object.assign(quran, { surah, ayah, page: pageOfAyah(surah, ayah) });
  if (currentPage === 'quran') showQuranPage(); else navTo('quran');
}
// Ayat pertama surah ini yang tampil di layar
function firstAyahShown() {
  const top = quranRoot.querySelector('.q-body').getBoundingClientRect().top - 8, rows = [...quranRoot.querySelectorAll(`[data-of^="${quran.surah}:"]`)];
  const row = quran.view === 'mushaf' ? rows[0] : rows.find(el => { const box = el.getBoundingClientRect(); return box.top + box.height / 3 >= top; }) || rows.at(-1); // tergeser sedikit masih dihitung
  return +row?.dataset.of.split(':')[1] || 1;
}

// ── Terjemahan ──
const translations = {};
// Kementerian Agama RI, lewat Quran.com
async function loadTranslation(surah) {
  if (translations[surah]) return translations[surah];
  const res = await fetch('https://api.quran.com/api/v4/quran/translations/33?chapter_number=' + surah, { signal: AbortSignal.timeout?.(10000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const list = (await res.json()).translations.map(t => t.text.replace(/<sup.*?<\/sup>/g, '').replace(/<[^>]+>/g, '').trim());
  if (list.length !== surahLength(surah)) throw new Error('Jumlah ayatnya tidak sama');
  return translations[surah] = list;
}
// Dipakai juga layar murojaah, tanpa artinya. word(kata) = isi tiap katanya. Nomor ayat menempel ke kata terakhirnya, tidak turun baris sendirian.
function translationRows(n, ayahs, { word = w => ayahText({ words: [w] }), meaning = true } = {}) {
  const text = a => { const words = a.words.map(word); return `${words.slice(0, -1).join(' ')} <span class="nw">${words.at(-1)} ${ayahMark(a.n)}</span>`; };
  return `${hasBismillah(n) ? `<p class="bismillah" lang="ar" dir="rtl">${ayahText(SURAHS[1].ayahs[0])}</p>` : ''}${
    ayahs.map(a => `<section class="q-a" data-of="${n}:${a.n}"><p lang="ar" dir="rtl">${text(a)}</p>${meaning ? '<small class="waiting"></small>' : ''}</section>`).join('')}${
    meaning ? '<p class="page-note" data-source></p>' : ''}`;
}
async function drawTranslation() {
  const n = quran.surah, body = quranRoot.querySelector('.q-body');
  const [data, opening] = await Promise.all([loadDynamicSurah(n), loadDynamicSurah(1)]);
  if (!body.isConnected) return;
  body.removeAttribute('aria-busy');
  if (!data || !opening) { body.innerHTML = quranFailed('Surah ini belum bisa dimuat. Cek internetmu.'); return; }
  body.innerHTML = `${translationRows(n, data.ayahs)}${n < 114 ? `<button class="text-btn wide" data-next>Lanjut ${surahName(n + 1)}</button>` : ''}`;
  body.scrollTop = 0;
  if (quran.ayah > 1) body.querySelector(`[data-of="${n}:${quran.ayah}"]`)?.scrollIntoView({ block: 'start' });
  quran.ayah = 0;
  rememberQuran();
  fillTranslation(body, n);
}
async function fillTranslation(root, n) {
  const source = root.querySelector('[data-source]');
  source.textContent = '';
  const list = await loadTranslation(n).catch(e => { reportProblem('Terjemahan gagal dimuat', e); return null; });
  if (!source.isConnected) return;
  root.querySelectorAll('.q-a').forEach(row => { const el = row.querySelector('small'); el.textContent = list?.[row.dataset.of.split(':')[1] - 1] || ''; el.classList.remove('waiting'); });
  source.innerHTML = list ? 'Terjemahan Kementerian Agama RI, dari Quran.com' : 'Terjemahannya belum bisa dimuat. <button class="text-btn" data-retry-text>Coba lagi</button>';
}

// ── Lembar tampilan dan lembar ayat ──
const VIEW_ART = {
  mushaf: '<rect x="5" y="4" width="46" height="60" rx="5" class="gold"/><path class="gold bar" d="M13 13h30"/><path d="M12 21h32M12 28h32M12 35h32M12 42h32M12 49h32M12 56h32"/>',
  arti: '<path d="M22 12h26"/><path class="soft" d="M8 21h34"/><path d="M14 35h34"/><path class="soft" d="M8 44h38M8 51h20"/>',
};
function openViewSheet() {
  openPickSheet({
    title: 'Jenis layout',
    body: `<div class="q-views">${QURAN_VIEWS.map(([key, name, note]) => `<button data-view="${key}" aria-pressed="${quran.view === key}"><svg viewBox="0 0 56 68" aria-hidden="true">${VIEW_ART[key]}</svg><span><b>${name}</b><small>${note}</small></span>${icon('check', 20)}</button>`).join('')}</div>`,
    onClick: d => {
      closePickSheet();
      if (d.view === quran.view) return;
      const ayah = firstAyahShown();
      quran.view = d.view;
      openQuran(quran.surah, ayah);
    },
  });
}
const quranAudio = new Audio();
function openAyahSheet(surah, ayah) {
  let playing = false;
  const draw = () => openPickSheet({
    title: `${surahName(surah)} ayat ${ayah}`,
    body: `<div class="choice-list">${choiceRow('data-from', 'mic', 'Murojaah dari ayat ini', 'Ayatnya disamarkan')}${choiceRow('data-listen', playing ? 'stop' : 'sound', playing ? 'Berhenti' : 'Dengarkan ayat ini')}</div>`,
    onClose: () => { playing = false; quranAudio.pause(); },
    onClick: d => {
      if ('from' in d) { closePickSheet(); openMurojaah({ surah, from: ayah, all: true }); return; }
      playing = !playing;
      if (playing) { quranAudio.src = getAudioUrl(surah, ayah); quranAudio.play().catch(() => {}); } else quranAudio.pause();
      draw();
      document.querySelector('#pick-sheet [data-listen]').focus({ preventScroll: true });
    },
  });
  const ended = message => { if (!playing) return; playing = false; if (message) showToast(message); draw(); };
  quranAudio.onended = () => ended();
  quranAudio.onerror = () => ended('Suaranya belum bisa dimuat. Cek internetmu.');
  draw();
}

onMushafSwipe(quranRoot, turnQuran);
quranRoot.addEventListener('touchstart', e => e.stopPropagation(), { passive: true }); // tarik untuk refresh tidak berlaku di sini
quranRoot.addEventListener('click', e => {
  const button = e.target.closest('button'), ayah = e.target.closest('.q-a');
  if (!button) { if (ayah) openAyahSheet(...ayah.dataset.of.split(':').map(Number)); return; }
  const d = button.dataset;
  if (d.turn) turnQuran(+d.turn);
  else if ('pick' in d) openSurahSheet(quran.surah, n => openQuran(n));
  else if ('view' in d) openViewSheet();
  else if ('murojaah' in d && quran.surah) openMurojaah({ surah: quran.surah, from: firstAyahShown(), all: true });
  else if ('next' in d) openQuran(quran.surah + 1);
  else if ('retryText' in d) fillTranslation(quranRoot, quran.surah);
  else if ('retry' in d) showQuranPage();
});
document.addEventListener('keydown', e => {
  if (currentPage !== 'quran' || !['ArrowLeft', 'ArrowRight'].includes(e.key) || document.querySelector('.pick-sheet.open, .night-screen.open, .streak-screen.open, .modal-backdrop.open')) return;
  turnQuran(e.key === 'ArrowLeft' ? 1 : -1);
});
