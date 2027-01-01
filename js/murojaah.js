// ════════════════════════════════════════════════════════════
//  LAYAR MUROJAAH: baca dari hafalan, ayatnya disamarkan. Tampilannya mengikuti pilihan di menu Al-Qur'an:
//  halaman mushaf, atau per ayat (murojaah.list). Artinya tidak ditampilkan, supaya tidak jadi petunjuk.
//  Mendengarkan dan menilai bacaan ada di app.js (CEK HAFALAN). Gambar halamannya dari quran.js.
// ════════════════════════════════════════════════════════════
const memorizedEntry = n => { const h = hafalanEntry(n); return h?.checkedAyahs.length ? h : null; };
// Dari Hafalanku atau Beranda: hanya ayat yang sudah dihafal
// part = { from, to }: hanya sebagian ayatnya, dari ajakan di Beranda
const reviewSurah = (surah, part) => openMurojaah({ surah, ...part });

// ── Layar bacaan ──
// all = semua ayat surahnya (dari menu Al-Qur'an), bukan hanya yang sudah dihafal
// mistakes = nomor kata yang keliru dan ucapan yang terdengar, skipped = nomor urut ayat yang dilewati
// note = nomor urut ayat di banner: hanya kekeliruan yang terbaru, sisanya ada di ringkasan akhir
let murojaah = null;
let murojaahStatus = '';
const guideAudio = new Audio();
let guidePlaying = false;

async function openMurojaah({ surah, from, to = 0, all = false }) {
  const page = currentPage, detail = page === 'hafalanku' && hkDetailSurah === surah;
  const loaded = await loadReading(surah);
  if (!loaded) { showToast('Surah belum bisa dimuat. Cek internetmu, lalu coba lagi.'); return; }
  if (murojaah || currentPage !== page) return; // sudah terbuka, atau pindah halaman selagi memuat
  openNightScreen('murojaah-session', closeMurojaah);
  startReading({ surah, from, to, all, detail });
}
async function loadReading(surah) {
  if (!await loadDynamicSurah(surah) || !await loadDynamicSurah(1)) return false;
  if (quran.view === 'arti') return true;
  // Halaman pertama dan terakhirnya bisa memuat surah lain
  return await loadMushaf() && (await Promise.all([pageOfAyah(surah, 1), pageOfAyah(surah, surahLength(surah))].map(loadMushafPage))).every(Boolean);
}
// Surah berikutnya dibuka di layar yang sama
function startReading({ surah, from, to = 0, all = false, detail = false }) {
  currentSurah = surah;
  localStorage.setItem('murajaah_last_surah', surah);
  const list = quran.view === 'arti';
  murojaah = { surah, from: from || 1, to, all, detail, list, before: [] }; // before = ayat yang dibaca sebelum pindah titik mulai
  document.getElementById('murojaah-session').innerHTML = `<div class="night-head"><button class="icon-btn" data-close aria-label="Berhenti dan kembali">${icon('close')}</button><b>${surahName(surah)}<small data-place></small></b><button class="soft-btn" data-start-at></button></div>
    <div class="q-body mode-uji${list ? ' list' : ''}" id="mushafBody">${list ? '' : '<div class="q-page"></div><div class="q-no"></div>'}</div><div id="murojaah-foot"></div>`;
  restartMurojaah();
  document.querySelector('#murojaah-foot [data-mic]').focus({ preventScroll: true });
}
async function reviewNext(surah) {
  const before = murojaah;
  const loaded = await loadReading(surah);
  if (murojaah !== before) return;
  if (!loaded) { showToast('Surah belum bisa dimuat. Cek internetmu, lalu coba lagi.'); return; }
  startReading({ surah, from: reviewPortion(hafalanEntry(surah)).from });
}
function closeMurojaah() {
  stopGuide();
  closePickSheet();
  clearTimeout(murojaah.turning);
  if (sessionActive) stopSession(true);
  if (!murojaah.done) saveReview();
  else if (readingResult().read.length) activityNote = `Selesai mengulang ${surahName(murojaah.surah)}`;
  if (murojaah.detail) hkKeepDetail = murojaah.surah;
  if (currentPage === 'quran') Object.assign(quran, { surah: murojaah.surah, ...(murojaah.list ? { ayah: murojaah.ayahs[currentAyahIndex] } : { page: murojaah.page }) });
  murojaah = null;
  resetReading();
  allWords = [];
  // Setelah navTo selesai, kecuali halaman streak muncul
  queueMicrotask(() => { if (!document.querySelector('.streak-screen.open, .pick-sheet.open')) document.querySelector('.page.active :is([data-turn-start], .dock [data-review], [data-murojaah])')?.focus({ preventScroll: true }); });
}
function resetReading() {
  clearTimeout(window._hafaFeedbackTimer); window._hafaFeedbackTimer = null;
  window._lastProcessedText = null;
  seenOk.clear(); heldWord = null;
}
// Pilih mulai dari ayat berapa. Yang sudah dibaca dicatat dulu, lalu bacaannya dimulai dari ayat itu.
const startChoices = () => { const { surah, all } = murojaah; return (!all && memorizedEntry(surah)?.checkedAyahs) || SURAHS[surah].ayahs.map(a => a.n); };
function openStartPicker() {
  if (sessionActive) stopSession(true);
  const { surah, ayahs, start, all } = murojaah, choices = startChoices();
  const cells = (typed = '') => choices.filter(n => String(n).startsWith(typed)).map(n => `<button data-ayah="${n}" aria-pressed="${n === ayahs[start]}">${n}</button>`).join('')
    || `<p class="page-note empty">${typed > surahLength(surah) ? `${surahName(surah)} hanya sampai ayat ${surahLength(surah)}` : `Ayat ${typed} belum ada di Hafalanku`}</p>`;
  const pick = n => { closePickSheet(); startFrom(n); };
  openPickSheet({
    title: 'Mulai dari ayat berapa?', note: all || !memorizedEntry(surah) ? surahName(surah) : `${surahName(surah)}, ayat yang sudah hafal`, tall: choices.length > 60,
    body: `${choices.length > 20 ? `<input class="search-box" inputmode="numeric" pattern="[0-9]*" maxlength="3" enterkeyhint="go" autocomplete="off" placeholder="Ketik nomor ayat" aria-label="Nomor ayat">` : ''}<div class="ayah-grid start-grid">${cells()}</div>`,
    onClick: d => pick(+d.ayah),
    onInput: input => { input.value = input.value.replace(/\D/g, ''); document.querySelector('#pick-sheet .start-grid').innerHTML = cells(input.value.replace(/^0+/, '')); },
  });
  const sheet = document.getElementById('pick-sheet'), input = sheet.querySelector('input');
  if (input) input.onkeydown = e => { if (e.key === 'Enter' && choices.includes(+input.value)) { e.preventDefault(); pick(+input.value); } };
  if (start) sheet.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'center' });
}
function startFrom(ayah) {
  murojaah.before = [...murojaah.before, ...readingResult().read];
  if (ayah < murojaah.from || ayah > murojaah.to) murojaah.to = 0; // di luar porsi ajakan Beranda: semua ayat hafalannya
  Object.assign(murojaah, { from: ayah, chosen: true });
  restartMurojaah();
}
// Mulai dari awal lagi
function restartMurojaah() {
  stopGuide();
  if (sessionActive) stopSession();
  hideFinish(document.getElementById('murojaah-session'));
  clearTimeout(murojaah.turning);
  if (murojaah.mistakes && !murojaah.done) saveReview();
  murojaah.round = hafalanEntry(murojaah.surah)?.round || [];
  resetReading();
  Object.assign(murojaah, { mistakes: new Map(), skipped: new Set(), note: null, done: false, chimed: -1, resume: null, turning: 0 });
  renderMushaf();
  setMicOff();
  renderMurojaahFoot(true);
}
// Siapkan kata yang akan dinilai. Elemen tiap kata dibuat sekali dan tetap dipakai walau halamannya berganti,
// karena mesin penilai mencatat hasilnya di nama kelas elemen itu.
function renderMushaf() {
  const { surah, from, to, all } = murojaah, data = SURAHS[surah];
  const known = !all && memorizedEntry(surah)?.checkedAyahs;
  const ayahs = known ? data.ayahs.filter(a => known.includes(a.n) && (!to || (a.n >= from && a.n <= to))) : data.ayahs;
  allWords = ayahs.flatMap((a, ayahIndex) => a.words.map((word, wordIndexInAyah) =>
    ({ norm: normalizeArabic(word), normStrict: normalizeArabicStrict(word), ref: word, original: word, ayahIndex, wordIndexInAyah, ayahN: a.n })));
  murojaah.words = new Map(ayahs.map(a => [a.n, []]));
  allWords.forEach(w => {
    w.el = document.createElement('span');
    w.el.className = 'w idle';
    w.el.innerHTML = ayahText({ words: [w.ref] });
    murojaah.words.get(w.ayahN).push(w.el);
  });
  prepareRefWords(allWords, surah);
  murojaah.ayahs = ayahs.map(a => a.n);
  murojaah.start = Math.max(0, ayahs.findIndex(a => a.n >= from));
  if (murojaah.list) showReadingList(ayahs);
  else murojaah.pages = [pageOfAyah(surah, murojaah.ayahs[0]), pageOfAyah(surah, murojaah.ayahs.at(-1))];
  currentAyahIndex = murojaah.start;
  cursor = liveEnd = allWords.findIndex(w => w.ayahIndex === murojaah.start);
  for (let i = 0; i < cursor; i++) { allWords[i].el.className = 'w passed'; allWords[i].el.dataset.before = ''; } // tetap disamarkan
  const button = document.querySelector('#murojaah-session [data-start-at]');
  button.innerHTML = `Mulai ayat ${murojaah.ayahs[murojaah.start]}${icon('down', 16)}`;
  button.hidden = startChoices().length < 2;
  murojaah.page = 0;
  highlightCursor(true);
  updateCurrentAyahHighlight();
}
// Tampilan per ayat: semua ayat yang dinilai, digeser ke bawah
function showReadingList(ayahs) {
  const { surah, words, to } = murojaah, body = document.getElementById('mushafBody');
  body.innerHTML = translationRows(surah, ayahs, { word: () => '<b></b>', meaning: false });
  body.querySelectorAll('.q-a').forEach((row, i) => { const own = words.get(ayahs[i].n); row.querySelectorAll('b').forEach((b, at) => b.replaceWith(own[at])); });
  body.scrollTop = 0;
  document.querySelector('#murojaah-session [data-place]').textContent = to ? `Ayat ${ayahs[0].n} sampai ${ayahs.at(-1).n}` : `${ayahs.length} ayat`;
}
// Tampilkan satu halaman mushaf, dengan kata-kata yang dinilai di tempatnya
function showReadingPage(p, moving = true) {
  const { surah, words, pages } = murojaah, body = document.getElementById('mushafBody'), step = moving ? Math.sign(p - murojaah.page) : 0;
  murojaah.page = p;
  paintMushaf(body.querySelector('.q-page'), p, { dir: step, prepare: page => page.querySelectorAll('.q-a, [data-surah]').forEach(el => {
    if (el.dataset.surah) { el.classList.toggle('other', +el.dataset.surah !== surah); return; }
    const [n, ayah] = el.dataset.of.split(':').map(Number), mine = n === surah && words.get(ayah);
    if (!mine) el.classList.add('off'); // surah lain, atau ayat yang belum dihafal
    else if (el.dataset.at) el.querySelector('b').replaceWith(mine[el.dataset.at]);
  }) });
  body.querySelector('.q-no').innerHTML = mushafPager(p, ...pages);
  document.querySelector('#murojaah-session [data-place]').textContent = murojaah.to ? `Ayat ${murojaah.ayahs[0]} sampai ${murojaah.ayahs.at(-1)}` : `Juz ${juzOfPage(p)}, halaman ${p}`;
  updateCurrentAyahHighlight();
}
// Halaman yang tidak punya ayat hafalan dilewati
function turnReading(step) {
  if (murojaah.list) return;
  const { surah, ayahs, pages, page } = murojaah, own = new Set(ayahs.map(n => pageOfAyah(surah, n)));
  let p = page + step;
  while (p >= pages[0] && p <= pages[1] && !own.has(p)) p += step;
  if (own.has(p) && !sessionActive) showReadingPage(p);
}
// Buka halaman tempat ayat ini, misalnya untuk melihat kata yang keliru
function showAyah(ayah) {
  if (murojaah.list) return; // semua ayatnya sudah ada di layar
  const p = pageOfAyah(murojaah.surah, ayah);
  clearTimeout(murojaah.turning);
  murojaah.turning = 0;
  if (p !== murojaah.page) showReadingPage(p);
}

// ── Dipanggil oleh mesin penilai di app.js ──
function highlightCursor(jump) {
  allWords.forEach((w, i) => {
    if (i === liveEnd) { if (['w idle', 'w skipped', 'w passed'].includes(w.el.className)) w.el.className = 'w cursor'; }
    else if (w.el.className === 'w cursor') w.el.className = i < liveEnd ? 'w passed' : 'w idle';
  });
  if (liveEnd < allWords.length) followWord(jump);
}
// Pindah ke halaman tempat kata berikutnya. Ditunggu sebentar, supaya kata terakhir halaman ini sempat terlihat hasilnya.
const PAGE_TURN_MS = 600;
function followWord(jump) {
  if (!document.getElementById('mushafBody')) return; // layarnya sudah ditutup
  if (murojaah.list) { scrollToWord(allWords[liveEnd].el, jump); return; }
  const nextPage = () => pageOfAyah(murojaah.surah, allWords[Math.min(liveEnd, allWords.length - 1)].ayahN);
  const turn = () => {
    murojaah.turning = 0;
    if (nextPage() !== murojaah.page) showReadingPage(nextPage(), !!murojaah.page);
    if (liveEnd < allWords.length) scrollToWord(allWords[liveEnd].el, true);
  };
  if (nextPage() === murojaah.page) { scrollToWord(allWords[liveEnd].el, jump); return; }
  if (jump || !murojaah.page) { clearTimeout(murojaah.turning); turn(); }
  else murojaah.turning ||= setTimeout(turn, PAGE_TURN_MS);
}
// Di layar pendek halamannya bisa digeser. Geser hanya kalau katanya sudah mendekati tepi, supaya bacaan tidak terus bergerak
function scrollToWord(el, jump) {
  if (!el.isConnected) return; // layarnya sudah ditutup
  const body = document.querySelector(murojaah.list ? '#mushafBody' : '#mushafBody .q-page'), box = body.getBoundingClientRect(), word = el.getBoundingClientRect();
  if (word.top > box.top + box.height * .12 && word.bottom < box.top + box.height * .72) return;
  if (word.top >= box.top && body.scrollTop === 0 && word.bottom < box.top + box.height * .72) return;
  body.scrollBy({ top: word.top - box.top - box.height * .3, behavior: jump || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}
function updateCurrentAyahHighlight() {
  const current = murojaah.done ? '' : `${murojaah.surah}:${murojaah.ayahs[currentAyahIndex]}`;
  document.querySelectorAll('#mushafBody .q-a').forEach(el => el.classList.toggle('current', el.dataset.of === current));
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
  if (!document.getElementById('mushafBody')) return; // kata terakhirnya baru dinilai saat layarnya ditutup
  document.querySelector('#murojaah-foot .btn-primary').focus({ preventScroll: true });
  murojaahFinish(); // selesai.js
}
// Tombol Selesai: boleh berhenti sebelum ayat terakhir
function finishReading() {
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
// Catat ke Hafalanku: ayat yang perlu dilatih, dan tanggalnya kalau sampai akhir atau semua ayatnya sudah kebagian
function saveReview() {
  const data = getHafalankuData(), h = data.find(x => x.surahNum === murojaah.surah);
  if (!h?.checkedAyahs.length) return;
  const { read, wrong, fluent } = readingResult();
  const weak = [...new Set([...(h.weak || []).filter(n => !fluent.includes(n)), ...wrong])].filter(n => h.checkedAyahs.includes(n)).sort((a, b) => a - b);
  // round = ayat yang sudah kebagian diulang di putaran ini. Lengkap semua: mulai putaran baru.
  const seen = new Set([...murojaah.round, ...read]);
  const complete = h.checkedAyahs.every(n => seen.has(n));
  const round = complete ? [] : h.checkedAyahs.filter(n => seen.has(n));
  // Titik mulai dipilih sendiri di tengah surah: belum dihitung sudah diulang sampai semua ayatnya kebagian
  const reachedEnd = murojaah.done && !(murojaah.chosen && murojaah.start);
  const finished = (reachedEnd || complete) && read.some(n => h.checkedAyahs.includes(n));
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
  const state = murojaah.done ? 'done' : 'read';
  const key = [state, sessionActive, murojaah.note, murojaah.mistakes.size, state === 'read' && canFinish()].join('|');
  if (key === _footKey && !force) { updateProgress(); return; }
  _footKey = key;
  document.getElementById('mushafBody').classList.toggle('live', sessionActive);
  redraw(foot, { done: doneFoot, read: listenFoot }[state]());
}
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
  const word = e.target.closest('.mode-uji .w.idle, .mode-uji .w.cursor, .mode-uji .w[data-before]');
  const wrong = e.target.closest('.mode-uji .w.wrong');
  if (wrong) return openMistake(allWords.findIndex(w => w.el === wrong));
  const number = e.target.closest('.mode-uji .q-a:not(.off) i');
  if (word) return peek([word], 2500);
  if (number) return peek(murojaah.words.get(+number.closest('.q-a').dataset.of.split(':')[1]), 4000);
  const button = e.target.closest('button');
  if (!button) return;
  const d = button.dataset;
  if ('close' in d) closeLayer();
  else if ('startAt' in d) openStartPicker();
  else if (d.turn) turnReading(+d.turn);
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
onMushafSwipe(document.getElementById('murojaah-session'), step => murojaah && turnReading(step));
