// ════════════════════════════════════════════════════════════
//  HALAMAN MUROJAAH: pilih surah, lalu baca di layar malam
//  Mendengarkan dan menilai bacaan ada di app.js (CEK HAFALAN).
// ════════════════════════════════════════════════════════════
const murojaahPick = { surah: 0, from: 1, tab: 'mine', query: '' };
const memorized = () => reviewOrder(getHafalankuData().filter(h => h.checkedAyahs.length));
const memorizedEntry = n => { const h = hafalanEntry(n); return h?.checkedAyahs.length ? h : null; };
const otherSurahs = () => getAllSurahList().map(s => s.num).filter(n => !memorizedEntry(n));

// ── Halaman pilih surah ──
function murojaahRow(n) {
  const h = memorizedEntry(n);
  const note = !h ? `${surahLength(n)} ayat`
    : `${h.checkedAyahs.length} ayat dihafal. ${h.lastReviewed ? `Terakhir diulang ${relativeDay(h.lastReviewed)}` : 'Belum pernah diulang'}`;
  return `<button class="pick-row" data-surah="${n}" aria-pressed="${n === murojaahPick.surah}"><span><b>${n}. ${surahName(n)}</b><small>${note}</small></span><i>${icon('check', 16)}</i></button>`;
}
const murojaahRows = () => murojaahPick.tab === 'mine' ? memorized().map(h => murojaahRow(h.surahNum)).join('')
  : otherSurahs().filter(n => matchesSearch(n, murojaahPick.query)).map(murojaahRow).join('') || noResult('Surah tidak ditemukan.');

function setMurojaahTab(tab) {
  const last = parseInt(localStorage.getItem('murajaah_last_surah'));
  const others = tab === 'other' ? otherSurahs() : [];
  Object.assign(murojaahPick, { tab, query: '', from: 1, surah: tab === 'mine' ? memorized()[0].surahNum : others.includes(last) ? last : others[0] });
}
// Dipanggil navTo setiap halaman ini dibuka
function showMurojaahPage() {
  const mine = memorized(), p = murojaahPick;
  if (!p.surah || (p.tab === 'mine') !== !!memorizedEntry(p.surah)) setMurojaahTab(mine.length ? 'mine' : 'other');
  renderMurojaahPage();
}
function renderMurojaahPage() {
  const { surah, from, tab, query } = murojaahPick, h = memorizedEntry(surah);
  redraw(document.getElementById('murojaah-root'), `<div class="page-night"><h2>Murojaah</h2><p class="page-note">Ulang kembali hafalanmu dengan cek otomatis.</p>${memorized().length
      ? `<div class="page-tabs" role="group" aria-label="Pilih surah dari">${[['mine', 'Hafalanku'], ['other', 'Surah lain']].map(([k, label]) => `<button data-tab="${k}" aria-pressed="${tab === k}">${label}</button>`).join('')}</div>` : ''}</div>
    <div class="page-sheet">${tab === 'other' ? searchBox(query) : ''}<div data-list>${murojaahRows()}</div></div>
    <div class="dock"><div class="dock-info"><p role="status"><b>${surahName(surah)}</b><span>${h ? `${h.checkedAyahs.length} ayat dihafal` : `${surahLength(surah)} ayat`}</span></p>
      <button data-from aria-label="Mulai dari ayat ${from}. Ubah">Dari ayat ${from}${icon('down', 16)}</button></div>
      <div class="button-row wide-right"><button class="btn-secondary" data-start="baca">Baca dulu</button><button class="btn-primary" data-start="uji">Mulai murojaah</button></div></div>`);
}
function openFromSheet() {
  const { surah, from } = murojaahPick, h = memorizedEntry(surah);
  const list = h ? [...h.checkedAyahs].sort((a, b) => a - b) : Array.from({ length: surahLength(surah) }, (_, i) => i + 1);
  openPickSheet({
    title: 'Mulai dari ayat berapa?', note: surahName(surah),
    body: `${list.length > 50 ? '<input class="search-box" type="text" inputmode="numeric" placeholder="Ketik nomor ayat" aria-label="Cari nomor ayat">' : ''}<div class="number-grid">${
      list.map(n => `<button data-ayah="${n}" aria-pressed="${n === from}">${n}</button>`).join('')}</div>`,
    onInput: input => document.querySelectorAll('#pick-sheet [data-ayah]').forEach(b => { b.hidden = !b.dataset.ayah.startsWith(input.value.replace(/\D/g, '')); }),
    onClick: d => { murojaahPick.from = +d.ayah; closePickSheet(); renderMurojaahPage(); document.querySelector('#murojaah-root [data-from]').focus({ preventScroll: true }); },
  });
  document.querySelector('#pick-sheet [data-ayah][aria-pressed=true]')?.scrollIntoView({ block: 'center' });
}
const murojaahRoot = document.getElementById('murojaah-root');
murojaahRoot.addEventListener('input', e => {
  murojaahPick.query = e.target.value;
  murojaahRoot.querySelector('[data-list]').innerHTML = murojaahRows();
});
murojaahRoot.addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  const d = button.dataset;
  if (d.tab) { setMurojaahTab(d.tab); renderMurojaahPage(); }
  else if (d.surah) { if (+d.surah !== murojaahPick.surah) Object.assign(murojaahPick, { surah: +d.surah, from: 1 }); renderMurojaahPage(); }
  else if ('from' in d) openFromSheet();
  else if (d.start) openMurojaah(d.start);
});
// Dari Hafalanku atau Beranda: langsung ke bacaan surah ini
// part = { from, to }: hanya sebagian ayatnya, dari ajakan di Beranda
function reviewSurah(n, part) {
  Object.assign(murojaahPick, { surah: n, from: part?.from || 1, tab: 'mine', query: '' });
  navTo('hafalan');
  openMurojaah('uji', part?.to);
}

// ── Layar bacaan ──
// mode: 'uji' (ayat disamarkan, bacaan dicek) atau 'baca'
// mistakes = nomor kata yang keliru dan ucapan yang terdengar, skipped = nomor urut ayat yang dilewati
// note = nomor urut ayat di banner: hanya kekeliruan yang terbaru, sisanya ada di ringkasan akhir
let murojaah = null;
let murojaahStatus = '';
const guideAudio = new Audio();
let guidePlaying = false;

async function openMurojaah(mode, to = 0) {
  const { surah, from } = murojaahPick;
  const data = await loadDynamicSurah(surah);
  if (!data) { showToast('Surah belum bisa dimuat. Cek internetmu, lalu coba lagi.'); return; }
  if (murojaah || currentPage !== 'hafalan') return; // sudah terbuka, atau pindah halaman selagi memuat
  currentSurah = surah;
  localStorage.setItem('murajaah_last_surah', surah);
  murojaah = { surah, from, to, mode, round: hafalanEntry(surah)?.round || [] };
  openNightScreen('murojaah-session', closeMurojaah);
  document.getElementById('murojaah-session').innerHTML = `<div class="night-head"><button class="icon-btn" data-close aria-label="Berhenti dan kembali memilih">${icon('close')}</button><b>${surahName(surah)}</b><button class="soft-btn" data-mode></button></div>
    <div class="mushaf" id="mushafBody"></div><div id="murojaah-foot"></div>`;
  restartMurojaah();
  document.querySelector('#murojaah-foot button.gold-round, #murojaah-foot .btn-gold')?.focus({ preventScroll: true });
}
function closeMurojaah() {
  stopGuide();
  closePickSheet();
  if (sessionActive) stopSession(true);
  if (!murojaah.done) saveReview();
  else if (readingResult().read.length) activityNote = `Selesai mengulang ${surahName(murojaah.surah)}`;
  murojaah = null;
  murojaahPick.from = 1;
  resetReading();
  allWords = []; allAyahs = [];
  showMurojaahPage();
  document.querySelector('#murojaah-root [data-start="uji"]').focus({ preventScroll: true });
}
function resetReading() {
  clearTimeout(window._hafaFeedbackTimer); window._hafaFeedbackTimer = null;
  window._lastProcessedText = null;
  seenOk.clear(); heldWord = null;
}
// Mulai dari awal lagi, juga dipakai saat ganti mode
function restartMurojaah() {
  stopGuide();
  if (sessionActive) stopSession();
  hideFinish(document.getElementById('murojaah-session'));
  if (murojaah.mistakes && !murojaah.done) saveReview();
  resetReading();
  Object.assign(murojaah, { mistakes: new Map(), skipped: new Set(), note: null, done: false, chimed: -1, resume: null });
  renderMushaf();
  const button = document.querySelector('#murojaah-session [data-mode]'), testing = murojaah.mode === 'uji';
  button.innerHTML = `${icon('show', 18)}Baca`;
  button.hidden = !testing; // saat baca, tombol murojaahnya sudah ada di bawah
  setMicOff();
  renderMurojaahFoot(true);
}
// Saat murojaah hanya ayat yang sudah dihafal, saat baca seluruh surah
function renderMushaf() {
  const { surah, from, to, mode } = murojaah, data = SURAHS[surah], body = document.getElementById('mushafBody');
  const known = mode === 'uji' && memorizedEntry(surah)?.checkedAyahs;
  const ayahs = known ? data.ayahs.filter(a => known.includes(a.n) && (!to || (a.n >= from && a.n <= to))) : data.ayahs;
  const hidden = known ? data.ayahs.length - known.length : 0, part = known && ayahs.length < known.length;
  body.className = `mushaf mode-${mode}`;
  body.innerHTML = `${data.bismillah && surah !== 1 && surah !== 9 ? `<p class="bismillah" lang="ar" dir="rtl">${ayahText(SURAHS[1].ayahs[0])}</p>` : ''}${
    ayahs.map(a => `<div class="ayah-row"><i>${a.n}</i><p lang="ar" dir="rtl">${a.words.map(w => `<span class="w idle">${ayahText({ words: [w] })}</span>`).join(' ')}</p></div>`).join('')}${
    part ? `<p class="page-note">Bagian hari ini: ayat ${from} sampai ${to}.</p>` : hidden ? `<p class="page-note">${hidden} ayat lain belum kamu hafal, jadi tidak ditampilkan.</p>` : ''}`;
  allAyahs = [...body.querySelectorAll('.ayah-row')];
  const spans = [...body.querySelectorAll('.w')];
  allWords = ayahs.flatMap((a, ayahIndex) => a.words.map((word, wordIndexInAyah) =>
    ({ norm: normalizeArabic(word), normStrict: normalizeArabicStrict(word), ref: word, original: word, ayahIndex, wordIndexInAyah, ayahN: a.n })));
  allWords.forEach((w, i) => { w.el = spans[i]; });
  prepareRefWords(allWords, surah);
  murojaah.ayahs = ayahs.map(a => a.n);
  murojaah.start = Math.max(0, ayahs.findIndex(a => a.n >= from));
  currentAyahIndex = murojaah.start;
  cursor = liveEnd = allWords.findIndex(w => w.ayahIndex === murojaah.start);
  body.scrollTop = 0;
  if (mode === 'baca') { if (murojaah.start) allAyahs[murojaah.start].scrollIntoView({ block: 'start' }); return; }
  for (let i = 0; i < cursor; i++) allWords[i].el.className = 'w passed';
  highlightCursor(true);
  updateCurrentAyahHighlight();
}

// ── Dipanggil oleh mesin penilai di app.js ──
function highlightCursor(jump) {
  allWords.forEach((w, i) => {
    if (i === liveEnd) { if (['w idle', 'w skipped', 'w passed'].includes(w.el.className)) w.el.className = 'w cursor'; }
    else if (w.el.className === 'w cursor') w.el.className = i < liveEnd ? 'w passed' : 'w idle';
  });
  if (liveEnd < allWords.length) scrollToWord(allWords[liveEnd].el, jump);
}
// Geser hanya kalau katanya sudah mendekati tepi, supaya bacaan tidak terus bergerak
function scrollToWord(el, jump) {
  if (!el.isConnected) return; // layarnya sudah ditutup
  const body = document.getElementById('mushafBody'), box = body.getBoundingClientRect(), word = el.getBoundingClientRect();
  if (word.top > box.top + box.height * .12 && word.bottom < box.top + box.height * .72) return;
  if (word.top >= box.top && body.scrollTop === 0 && word.bottom < box.top + box.height * .72) return;
  body.scrollBy({ top: word.top - box.top - box.height * .3, behavior: jump || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}
function updateCurrentAyahHighlight() {
  allAyahs.forEach((row, i) => row.classList.toggle('current', i === currentAyahIndex && !murojaah.done));
}
function readingProgress() {
  const first = allWords.findIndex(w => w.ayahIndex === murojaah.start);
  return murojaah.done ? 100 : (Math.max(liveEnd, murojaah.resume ?? 0) - first) / (allWords.length - first) * 100;
}
function updateProgress() {
  const bar = document.querySelector('#murojaah-foot .play-progress u');
  if (bar) bar.style.width = readingProgress() + '%';
}
function setDot(state, text) {
  murojaahStatus = text;
  const el = document.querySelector('#murojaah-foot [data-status]');
  if (el) el.textContent = text;
}
function setMicOff() {
  setDot('', readingProgress() ? 'Dijeda. Tekan mikrofon untuk lanjut' : 'Tekan mikrofon, lalu mulai membaca');
}
function onSurahComplete() {
  murojaah.done = true;
  if (sessionActive) stopSession();
  saveReview();
  updateCurrentAyahHighlight();
  renderMurojaahFoot();
  document.querySelector('#murojaah-foot .btn-primary').focus({ preventScroll: true });
  murojaahFinish(); // selesai.js
}
// Tombol Selesai: boleh berhenti sebelum ayat terakhir
function finishReading() {
  if (murojaah.mode === 'baca') { readingFinish(); return; } // selesai.js
  if (sessionActive) stopSession(true);
  if (murojaah.done) return; // ucapan terakhirnya ternyata sampai akhir, layar selesainya sudah muncul
  saveReview();
  renderMurojaahFoot();
  murojaahFinish();
}

// Ayat yang dibaca sampai habis di sesi ini, dan yang keliru (nomor ayat)
function readingResult() {
  const { ayahs, start, mistakes, skipped, done } = murojaah;
  const at = Math.max(cursor, murojaah.resume ?? 0); // sedang mengulang satu ayat: yang sesudahnya tetap dihitung
  const end = done || at >= allWords.length ? ayahs.length : allWords[at].ayahIndex;
  const read = ayahs.map((_, i) => i).filter(i => i >= start && i < end && !skipped.has(i));
  const wrong = new Set([...mistakes.keys()].map(i => allWords[i].ayahIndex));
  if (murojaah.resume != null) wrong.add(murojaah.repeating); // ayat keliru yang belum selesai diulang
  const numbers = list => [...list].map(i => ayahs[i]);
  return { end, read: numbers(read), wrong: numbers(wrong).sort((a, b) => a - b), skipped: numbers(skipped), fluent: numbers(read.filter(i => !wrong.has(i))) };
}
// Catat ke Hafalanku: ayat yang perlu dilatih, dan tanggalnya kalau sampai akhir
function saveReview() {
  const data = getHafalankuData(), h = data.find(x => x.surahNum === murojaah.surah);
  if (murojaah.mode !== 'uji' || !h?.checkedAyahs.length) return;
  const { read, wrong, fluent } = readingResult();
  const weak = [...new Set([...(h.weak || []).filter(n => !fluent.includes(n)), ...wrong])].sort((a, b) => a - b);
  const finished = murojaah.done && read.length > 0;
  // round = ayat yang sudah kebagian diulang di putaran ini. Lengkap semua: mulai putaran baru.
  const seen = new Set([...murojaah.round, ...read]);
  const round = h.checkedAyahs.every(n => seen.has(n)) ? [] : h.checkedAyahs.filter(n => seen.has(n));
  if (!finished && weak.join() === (h.weak || []).join() && round.join() === (h.round || []).join()) return;
  Object.assign(h, { weak, round });
  if (finished) h.lastReviewed = localDateStr();
  saveHafalankuData(data);
}

// ── Bagian bawah layar: sesuai keadaannya ──
let _footKey = '';
function renderMurojaahFoot(force) {
  const foot = document.getElementById('murojaah-foot');
  if (!murojaah || !foot) return;
  const state = murojaah.mode === 'baca' ? 'baca' : murojaah.done ? 'done' : 'read';
  const key = [state, sessionActive, murojaah.note, murojaah.mistakes.size, state === 'read' && canFinish()].join('|');
  if (key === _footKey && !force) { updateProgress(); return; }
  _footKey = key;
  redraw(foot, { baca: readFoot, done: doneFoot, read: listenFoot }[state]());
}
const readFoot = () => `<div class="night-foot raised"><p class="night-status">Mode baca, bacaanmu tidak dicek</p><div class="button-row wide-right"><button class="soft-btn" data-finish>${icon('check', 18)}Selesai</button><button class="btn-gold" data-mode>Mulai murojaah</button></div></div>`;
const canFinish = () => readingResult().read.length > 0; // minimal 1 ayat selesai dibaca
const mistakeNote = () => {
  const { note, ayahs } = murojaah;
  if (note == null) return '';
  return `<div class="mistake-note"><p role="status"><b>Ada yang keliru di ayat ${ayahs[note]}</b></p><div class="button-row"><button class="btn-secondary" data-dismiss>Abaikan</button><button class="btn-primary" data-repeat="${note}">Ulangi ayat ${ayahs[note]}</button></div></div>`;
};
const listenFoot = () => `<div class="night-foot raised">${mistakeNote()}<p class="night-status" role="status" data-status>${murojaahStatus}</p>
  <div class="play-progress" aria-hidden="true"><u style="width:${readingProgress()}%"></u></div>
  <div class="talk-row"><button class="soft-btn" data-skip>${icon('skip', 18)}Lewati</button>${micButton(sessionActive)}<button class="soft-btn" data-finish${canFinish() ? '' : ' disabled'}>${icon('check', 18)}Selesai</button></div></div>`;
const micButton = live => `<button class="gold-round${live ? ' live' : ''}" data-mic aria-pressed="${live}" aria-label="${live ? 'Berhenti dulu' : 'Mulai membaca'}">${icon(live ? 'stop' : 'mic', 30)}</button>`;
// Lembar perbandingan, dibuka dengan mengetuk kata merah
function openMistake(index) {
  if (sessionActive) stopSession(true); // supaya suara qari dan obrolan tidak ikut dinilai
  const word = allWords[index], said = murojaah.mistakes.get(index);
  const draw = () => openPickSheet({
    title: said ? 'Kata yang keliru' : 'Kata yang terlewat', note: `${surahName(murojaah.surah)}, ayat ${word.ayahN}`,
    body: `<div class="compare"><div class="wrong"><small>Kamu baca</small>${said ? `<p lang="ar" dir="rtl">${escapeHtml(said)}</p>` : '<p class="missed">Tidak terdengar</p>'}</div><div class="right"><small>Yang benar</small><p lang="ar" dir="rtl">${ayahText({ words: [word.ref] })}</p></div></div>`,
    footer: `<div class="button-row"><button class="btn-secondary" data-guide aria-pressed="${guidePlaying}">${icon(guidePlaying ? 'stop' : 'sound', 18)}${guidePlaying ? 'Berhenti' : 'Dengar ayat'}</button><button class="btn-primary" data-repeat>Ulangi ayat</button></div>`,
    onClick: d => {
      if ('guide' in d) return playGuide(word.ayahN, draw);
      stopGuide(); closePickSheet(); repeatAyah(word.ayahIndex);
    },
  });
  draw();
}
function doneFoot() {
  const { read, wrong, skipped, fluent } = readingResult(), total = murojaah.ayahs.length - murojaah.start;
  const unsure = allWords.some(w => w.el.className === 'w unsure');
  const line = (label, value) => `<li><span>${label}</span><b>${value}</b></li>`;
  return `<div class="result-sheet"><div class="result-head" role="status"><i>${icon('check', 24)}</i><div><b>${read.length ? 'Selesai mengulang' : 'Semua ayat dilewati'}</b><small>${surahName(murojaah.surah)}, ayat ${ayahRanges(murojaah.ayahs.slice(murojaah.start))}</small></div></div>
    <ul class="summary">${line('Lancar', `${fluent.length} dari ${total} ayat`)}${wrong.length ? line('Ada yang keliru', `Ayat ${ayahRanges(wrong)}`) : ''}${skipped.length ? line('Dilewati', `Ayat ${ayahRanges(skipped)}`) : ''}</ul>
    ${unsure ? '<p class="page-note">Kata bergaris titik-titik kurang jelas terdengar.</p>' : ''}
    <div class="button-row wide-right">${wrong.length ? `<button class="btn-secondary" data-repeat="${murojaah.ayahs.indexOf(wrong[0])}">Ulangi ayat ${wrong[0]}</button>` : '<button class="btn-secondary" data-restart>Ulangi</button>'}<button class="btn-primary" data-close>Selesai</button></div></div>`;
}

// ── Dengar ayat yang keliru (mikrofonnya sudah mati, jadi suara qari tidak ikut dinilai) ──
let guideRedraw = null;
function playGuide(ayah, redrawSheet) {
  guideRedraw = redrawSheet;
  if (guidePlaying) { stopGuide(); guideRedraw(); return; }
  guidePlaying = true;
  guideAudio.src = getAudioUrl(murojaah.surah, ayah);
  guideAudio.play().catch(() => {});
  guideRedraw();
}
function stopGuide() { guidePlaying = false; guideAudio.pause(); }
function guideEnded(message) {
  if (!guidePlaying) return;
  guidePlaying = false;
  if (message) showToast(message);
  if (document.querySelector('#pick-sheet.open [data-guide]')) guideRedraw();
}
guideAudio.addEventListener('ended', () => guideEnded());
guideAudio.addEventListener('error', () => guideEnded('Suaranya belum bisa dimuat. Cek internetmu.'));

document.getElementById('murojaah-session').addEventListener('click', e => {
  const word = e.target.closest('.mode-uji .w.idle, .mode-uji .w.cursor');
  const wrong = e.target.closest('.mode-uji .w.wrong');
  if (wrong) return openMistake(allWords.findIndex(w => w.el === wrong));
  const number = e.target.closest('.mode-uji .ayah-row > i');
  if (word) return peek([word], 2500);
  if (number) return peek(number.parentElement.querySelectorAll('.w'), 4000);
  const button = e.target.closest('button');
  if (!button) return;
  const d = button.dataset;
  if ('close' in d) closeLayer();
  else if ('mode' in d) { murojaah.mode = murojaah.mode === 'uji' ? 'baca' : 'uji'; restartMurojaah(); document.querySelector('#murojaah-foot button.gold-round, #murojaah-foot .btn-gold').focus({ preventScroll: true }); }
  else if ('finish' in d) finishReading();
  else if ('mic' in d) { stopGuide(); if (sessionActive) stopSession(true); else startSession(); }
  else if (d.repeat) repeatAyah(+d.repeat);
  else if ('dismiss' in d) { dismissMistake(); document.querySelector('#murojaah-foot [data-mic]').focus({ preventScroll: true }); }
  else if ('restart' in d) restartMurojaah();
  else if ('skip' in d) skipForward();
});
// Ketuk kata (atau nomor ayat) untuk mengintip sebentar. Memakai data-, karena mesin membaca nama kelasnya.
function peek(words, ms) {
  words.forEach(w => { w.dataset.peek = ''; });
  setTimeout(() => words.forEach(w => { delete w.dataset.peek; }), ms);
}
