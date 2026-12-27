// ════════════════════════════════════════════════════════════
//  HALAMAN HAFALANKU: daftar surah dan detail tiap surah
//  Data, setoran, dan sinkronisasinya ada di app.js.
// ════════════════════════════════════════════════════════════
let hkDetailSurah = null;    // surah yang detailnya terbuka
let hkShowAllAyahs = false;
let hkListScroll = 0;
let hkKeepDetail = null;     // surah yang detailnya tetap terbuka setelah layar di atasnya ditutup
const HK_AYAH_LIMIT = 60;

const isComplete = h => h.checkedAyahs.length >= surahLength(h.surahNum);
const percentDone = h => h.checkedAyahs.length / surahLength(h.surahNum) * 100;
const progressLine = h => `<div class="progress-line" aria-hidden="true"><i style="width:${percentDone(h)}%"></i></div>`;

const hafalanNote = h => !h.checkedAyahs.length ? 'Belum ada ayat yang hafal'
  : h.lastReviewed ? `Diulang ${relativeDay(h.lastReviewed)}` : 'Belum diulang';

// Ajakan masuk untuk tamu yang sudah punya hafalan; di halaman kosong cukup satu baris
const guestNotice = () => currentUser ? '' :
  `<div class="notice"><p><b>Simpan hafalanmu ke akun</b>Supaya tidak hilang kalau ganti HP.</p><button data-login>Masuk</button></div>`;

const hafalanEmpty = () => `<div class="empty-state"><img src="img/hafalan-kosong.svg" width="210" height="231" alt="">
  <h3>Belum ada hafalan</h3><p>Pilih surah yang sedang kamu hafal, lalu hafalkan ayat demi ayat.</p>
  <button class="btn-primary" data-add>Tambah surah pertama</button>${
    currentUser ? '' : '<p class="login-line">Sudah pernah mencatat hafalan? <button class="text-btn" data-login>Masuk</button></p>'}</div>`;

// Kartu surah yang belum selesai
function learningCard(h) {
  const n = h.surahNum, done = h.checkedAyahs.length, total = surahLength(n);
  return `<div class="surah-card"><button class="surah-open" data-open="${n}" aria-label="${surahName(n)}, ${done} dari ${total} ayat. Lihat detail">
      <span><b>${n}. ${surahName(n)}</b><small>${done} dari ${total} ayat. ${hafalanNote(h)}</small></span>${icon('next', 18)}</button>${progressLine(h)}
    <div class="button-row${done ? '' : ' single'}">${done ? `<button class="btn-secondary" data-review="${n}">Murojaah</button>` : ''}<button class="btn-primary" data-record="${n}">${done || learnProgress(n) ? `Lanjut ayat ${nextLearnAyah(n)}` : 'Mulai menghafal'}</button></div></div>`;
}
// Baris surah yang sudah hafal semua
function completeRow(h) {
  const n = h.surahNum;
  return `<div class="surah-row"><button class="surah-open" data-open="${n}" aria-label="${surahName(n)}, semua ayat sudah hafal. Lihat detail"><span class="done-mark">${icon('check', 24)}</span>
      <span><b>${n}. ${surahName(n)}</b><small>${surahLength(n)} ayat. ${hafalanNote(h)}</small></span>${icon('next', 18)}</button></div>`;
}

function hafalanListHtml(data) {
  const learning = data.filter(h => !isComplete(h)), complete = reviewOrder(data.filter(isComplete));
  return `<div class="page-night"><h2>Hafalanku</h2>${data.length
      ? `<div class="big-stats"><div><b>${data.reduce((sum, h) => sum + h.checkedAyahs.length, 0)}</b><span>ayat dihafal</span></div><div><b>${complete.length}</b><span>dari ${data.length} surah selesai</span></div></div>
        <button class="btn-gold" data-add>${icon('plus', 18)}Hafalan baru</button>`
      : '<p class="page-note">Catat hafalanmu, sedikit demi sedikit.</p>'}</div>
    <div class="page-sheet">${data.length ? '' : hafalanEmpty()}${
      learning.length ? `<h3 class="group-title">Sedang dihafal</h3>${learning.map(learningCard).join('')}` : ''}${
      complete.length ? `<h3 class="group-title">Sudah hafal</h3><div class="soft-card">${complete.map(completeRow).join('')}</div>` : ''}${data.length ? guestNotice() : ''}</div>`;
}

function ayahGrid(h) {
  const total = surahLength(h.surahNum), done = new Set(h.checkedAyahs);
  const shown = hkShowAllAyahs ? total : Math.min(total, HK_AYAH_LIMIT);
  let cells = '';
  for (let n = 1; n <= shown; n++) cells += `<i class="${done.has(n) ? 'done' : ''}">${n}</i>`;
  return `<div class="ayah-grid" role="img" aria-label="Sudah hafal ayat ${ayahRanges(h.checkedAyahs) || 'belum ada'}">${cells}</div>${
    total > HK_AYAH_LIMIT ? `<button class="text-btn" data-all-ayahs>${hkShowAllAyahs ? 'Ringkas' : `Tampilkan semua ${total} ayat`}</button>` : ''}`;
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
function shortDate(date) {
  const [y, m, d] = (date || '').slice(0, 10).split('-').map(Number);
  return y && m && d ? `${d} ${MONTHS_SHORT[m - 1]} ${y}` : 'Tanpa tanggal';
}
function durationText(seconds) {
  const m = Math.floor((seconds || 0) / 60), s = (seconds || 0) % 60;
  return m ? `${m} menit${s ? ` ${s} detik` : ''}` : `${s} detik`;
}
const clock = seconds => `${Math.floor((seconds || 0) / 60)}:${String(Math.floor((seconds || 0) % 60)).padStart(2, '0')}`;
function recordingList(h) {
  const newest = h.recordings.map((r, i) => ({ r, i })).reverse();
  return `<div class="section-head"><h3>Rekaman</h3>${newest.length ? `<span>${newest.length} rekaman</span>` : ''}</div>${
    newest.length ? `<div class="recordings">${newest.map(({ r, i }) => {
      const range = r.from === r.to ? r.from : `${r.from}–${r.to}`;
      return `<div><button class="play-btn" data-play="${i}" aria-label="Putar rekaman ayat ${range}"${r.audioUrl ? '' : ' disabled'}>${icon('play', 18)}</button>
        <div class="recording-info"><b>Ayat ${range}</b><small>${shortDate(r.date)}, ${r.audioUrl ? durationText(r.duration) : 'tanpa suara'}</small>${
          r.audioUrl ? `<audio preload="none" data-rec-url="${escapeHtml(r.audioUrl)}"></audio>` : ''}</div>
        ${reviewAskButton(r.audioUrl, i, range)}<button class="icon-btn" data-edit="${i}" aria-label="Ubah rentang ayat ${range}">${icon('edit', 19)}</button><button class="icon-btn danger" data-delete="${i}" aria-label="Hapus rekaman ayat ${range}">${icon('trash', 19)}</button>${r.audioUrl ? `<div class="recording-bar" hidden><span data-now>0:00</span>
          <input type="range" min="0" max="${r.duration || 1}" step="any" value="0" data-seek aria-label="Posisi rekaman ayat ${range}"><span data-length>${clock(r.duration)}</span></div>` : ''}${reviewRow(r.audioUrl)}</div>`;
    }).join('')}</div>` : '<p class="page-note">Belum ada rekaman. Setor bacaanmu untuk menandai ayat yang hafal.</p>'}`;
}

function hafalanDetailHtml(h) {
  const n = h.surahNum, done = h.checkedAyahs.length, total = surahLength(n), complete = isComplete(h);
  const missing = Array.from({ length: total }, (_, i) => i + 1).filter(x => !h.checkedAyahs.includes(x));
  return `<div class="page-night detail"><button class="icon-btn" data-back aria-label="Kembali ke Hafalanku">${icon('back')}</button><h2>${surahName(n)}</h2>
      <p>${complete ? `Semua ${total} ayat sudah hafal` : done ? `${done} dari ${total} ayat hafal` : `${total} ayat, belum dimulai`}</p>${progressLine(h)}
      <p class="page-note">${h.lastReviewed ? `Terakhir diulang ${relativeDay(h.lastReviewed)}` : done ? 'Belum pernah diulang' : 'Setor ayat pertama untuk mulai'}</p></div>
    <div class="page-sheet"><div class="section-head"><h3>Ayat yang hafal</h3><span>${complete ? 'Semua ayat' : done ? `Belum: ${ayahRanges(missing)}` : 'Belum ada'}</span></div>
      ${ayahGrid(h)}
      ${recordingList(h)}<button class="text-btn danger wide" data-remove>Hapus surah dari Hafalanku</button></div>
    <div class="dock"><div class="button-row single">${complete
      ? `<button class="btn-primary" data-review="${n}">${icon('mic', 18)}Murojaah Hafalan</button>`
      : `<button class="btn-primary" data-record="${n}">${icon('mic', 18)}Setor Ayat</button>`}</div></div>`;
}

function renderHafalankuList() {
  const root = document.getElementById('hafalanku-root');
  const data = getHafalankuData();
  const entry = hkDetailSurah && data.find(h => h.surahNum === hkDetailSurah);
  if (!entry) hkDetailSurah = null;
  root.classList.toggle('is-empty', !data.length);
  root.classList.toggle('has-dock', !!entry);
  redraw(root, entry ? hafalanDetailHtml(entry) : hafalanListHtml(data));
  signRecordingPlayers(root.querySelectorAll('audio[data-rec-url]'));
}

function openHafalanDetail(n) {
  const app = document.getElementById('app');
  hkListScroll = app.scrollTop;
  hkDetailSurah = n;
  hkShowAllAyahs = false;
  pushLayer();
  renderHafalankuList();
  app.scrollTo({ top: 0, behavior: 'instant' });
  document.querySelector('#hafalanku-root [data-back]').focus({ preventScroll: true });
}
// Dipanggil navTo. Kembali dari detail: daftar muncul lagi di posisi semula.
function showHafalankuPage() {
  if (hkKeepDetail) { hkDetailSurah = hkKeepDetail; hkKeepDetail = null; renderHafalankuList(); return; }
  const from = hkDetailSurah;
  hkDetailSurah = null;
  renderHafalankuList();
  if (!from) return;
  document.getElementById('app').scrollTo({ top: hkListScroll, behavior: 'instant' });
  document.querySelector(`#hafalanku-root [data-open="${from}"]`)?.focus({ preventScroll: true });
}

function toggleRecordingPlay(button) {
  const audio = button.parentElement.querySelector('audio');
  if (!audio) { showToast('Rekaman tidak tersedia'); return; }
  if (!audio.paused) { audio.pause(); return; }
  document.querySelectorAll('#hafalanku-root audio').forEach(a => { if (a !== audio) a.pause(); });
  audio.play().catch(() => {}); // kalau gagal dimuat, signRecordingPlayers mencoba sekali lagi
}
// Bar menit rekaman: muncul setelah diputar, dan bisa digeser
function showRecordingTime(bar, seconds) {
  const input = bar.querySelector('input');
  input.value = seconds;
  input.style.setProperty('--played', `${seconds / input.max * 100}%`);
  input.setAttribute('aria-valuetext', `${clock(seconds)} dari ${clock(input.max)}`);
  bar.querySelector('[data-now]').textContent = clock(seconds);
}
// Event media tidak naik ke induknya, jadi ditangkap di fase capture
['play', 'pause', 'ended', 'timeupdate', 'durationchange'].forEach(type => document.getElementById('hafalanku-root').addEventListener(type, e => {
  const audio = e.target, row = audio.closest?.('.recordings > div'), bar = row?.querySelector('.recording-bar');
  if (!bar) return;
  if (type === 'timeupdate') { if (!('dragging' in bar.dataset)) showRecordingTime(bar, audio.currentTime); return; }
  if (type === 'durationchange') {
    // Rekaman dari browser sering tidak mencatat panjangnya; saat itu dipakai lama rekaman yang tersimpan
    if (!isFinite(audio.duration)) return;
    bar.querySelector('input').max = audio.duration;
    bar.querySelector('[data-length]').textContent = clock(Math.round(audio.duration));
    return;
  }
  const playing = type === 'play', button = row.querySelector('[data-play]');
  button.innerHTML = icon(playing ? 'pause' : 'play', 18);
  button.setAttribute('aria-label', button.getAttribute('aria-label').replace(/^\S+/, playing ? 'Jeda' : 'Putar'));
  if (playing) bar.hidden = false;
  if (type === 'ended') showRecordingTime(bar, 0);
}, true));
['input', 'change'].forEach(type => document.getElementById('hafalanku-root').addEventListener(type, e => {
  if (!('seek' in e.target.dataset)) return;
  const bar = e.target.parentElement;
  showRecordingTime(bar, +e.target.value);
  if (type === 'input') { bar.dataset.dragging = ''; return; }
  delete bar.dataset.dragging;
  bar.parentElement.querySelector('audio').currentTime = +e.target.value;
}));

document.getElementById('hafalanku-root').addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  const d = button.dataset;
  if (d.open) openHafalanDetail(+d.open);
  else if ('back' in d) closeLayer();
  else if ('add' in d) openAddHafalan();
  else if ('login' in d) openAuthModal();
  else if (d.record) openLearning(+d.record); // hafal.js
  else if (d.review) reviewSurah(+d.review); // murojaah.js
  else if (d.play) toggleRecordingPlay(button);
  else if (d.askReview) askReviewFor(hkDetailSurah, +d.askReview); // simak.js
  else if (runReviewAction(button)) return;
  else if (d.edit) openEditSetoranModal(hkDetailSurah, +d.edit);
  else if (d.delete) confirmDeleteSetoran(hkDetailSurah, +d.delete);
  else if ('allAyahs' in d) { hkShowAllAyahs = !hkShowAllAyahs; renderHafalankuList(); }
  else if ('remove' in d) removeHafalanSurah(hkDetailSurah);
});

// Satu pintu untuk menambah: lanjutkan surah yang belum selesai, atau mulai surah lain
function openAddHafalan() {
  const learning = getHafalankuData().filter(h => !isComplete(h));
  if (!learning.length) { openAddSurahModal(); return; }
  openPickSheet({
    title: 'Tambah hafalan baru',
    note: 'Lanjutkan surah yang belum selesai, atau mulai surah lain.',
    body: `<div class="continue-list">${learning.map(h => {
      const n = h.surahNum, next = nextLearnAyah(n); // hafal.js
      return `<button data-record="${n}"><b>${n}. ${surahName(n)}</b><span>${h.checkedAyahs.length || learnProgress(n) ? 'Lanjut' : 'Mulai'} dari ayat ${next}</span></button>`;
    }).join('')}</div>`,
    footer: '<button class="btn-secondary" data-other>Mulai surah lain</button>',
    onClick: d => { closePickSheet(); if (d.record) openLearning(+d.record); else openAddSurahModal(); },
  });
}
