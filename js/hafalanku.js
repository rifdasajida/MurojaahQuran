// ════════════════════════════════════════════════════════════
//  HALAMAN HAFALANKU: daftar surah dan detail tiap surah
//  Data, setoran, dan sinkronisasinya ada di app.js.
// ════════════════════════════════════════════════════════════
let hkDetailSurah = null;    // surah yang detailnya terbuka
let hkShowAllAyahs = false;
let hkListScroll = 0;
const HK_AYAH_LIMIT = 60;

const isComplete = h => h.checkedAyahs.length >= surahLength(h.surahNum);
const percentDone = h => h.checkedAyahs.length / surahLength(h.surahNum) * 100;
const progressLine = h => `<div class="progress-line" aria-hidden="true"><i style="width:${percentDone(h)}%"></i></div>`;

// Setoran yang belum pernah diulang sejak direkam
function freshRecording(h) {
  const r = h.recordings[h.recordings.length - 1];
  return r?.date && daysSince(r.date) <= 7 && (!h.lastReviewed || r.date > h.lastReviewed) ? r : null;
}
function hafalanNote(h) {
  const weak = weakAyahs(h), fresh = freshRecording(h);
  if (!h.checkedAyahs.length) return 'Belum ada ayat yang hafal';
  if (weak.length) return `<b class="warn-text">Perlu dilatih: ayat ${ayahRanges(weak)}</b>`;
  if (fresh) return `<b class="warn-text">Ayat ${fresh.from === fresh.to ? fresh.from : `${fresh.from}–${fresh.to}`} baru, ${daysSince(fresh.date) < 1 ? 'ulangi besok' : 'yuk diulang'}</b>`;
  return h.lastReviewed ? `Diulang ${relativeDay(h.lastReviewed)}` : 'Belum pernah diulang';
}

const guestNotice = () => currentUser ? '' :
  `<div class="notice"><p><b>Kamu belum masuk</b>Hafalanmu cuma tersimpan di perangkat ini.</p><button data-login>Masuk</button></div>`;

const hafalanEmpty = () => `<div class="empty-state"><img src="img/hafalan-kosong.svg" width="210" height="231" alt="">
  <h3>Belum ada hafalan</h3><p>Pilih surah yang sedang kamu hafal, lalu setor bacaanmu ayat demi ayat.</p>
  <button class="btn-primary" data-add>Tambah surah pertama</button></div>`;

// Kartu surah yang belum selesai
function learningCard(h) {
  const n = h.surahNum, done = h.checkedAyahs.length, total = surahLength(n), next = Math.max(0, ...h.checkedAyahs) + 1;
  return `<div class="surah-card"><button class="surah-open" data-open="${n}" aria-label="${surahName(n)}, ${done} dari ${total} ayat. Lihat detail">
      <span><b>${n}. ${surahName(n)}</b><small>${done} dari ${total} ayat. ${hafalanNote(h)}</small></span>${icon('next', 18)}</button>${progressLine(h)}
    <div class="button-row${done ? '' : ' single'}">${done ? `<button class="btn-secondary" data-review="${n}">Ulangi</button>` : ''}<button class="btn-primary" data-record="${n}">${
      !done ? 'Mulai hafalan' : next <= total ? `Lanjut ayat ${next}` : 'Lengkapi ayat'}</button></div></div>`;
}
// Baris surah yang sudah hafal semua
function completeRow(h) {
  const n = h.surahNum;
  return `<div class="surah-row"><button class="surah-open" data-open="${n}" aria-label="${surahName(n)}, semua ayat sudah hafal. Lihat detail"><span class="done-mark">${icon('check', 24)}</span>
      <span><b>${n}. ${surahName(n)}</b><small>${surahLength(n)} ayat. ${hafalanNote(h)}</small></span></button>
    <button class="pill-btn" data-review="${n}" aria-label="Ulangi ${surahName(n)}">Ulangi</button></div>`;
}

function hafalanListHtml(data) {
  const learning = data.filter(h => !isComplete(h)), complete = reviewOrder(data.filter(isComplete));
  return `<div class="page-night"><h2>Hafalanku</h2>${data.length
      ? `<div class="big-stats"><div><b>${data.reduce((sum, h) => sum + h.checkedAyahs.length, 0)}</b><span>ayat dihafal</span></div><div><b>${complete.length}</b><span>dari ${data.length} surah selesai</span></div></div>
        <button class="btn-gold" data-add>${icon('plus', 18)}Hafalan baru</button>`
      : '<p class="page-note">Catat hafalanmu, sedikit demi sedikit.</p>'}</div>
    <div class="page-sheet">${guestNotice()}${data.length ? '' : hafalanEmpty()}${
      learning.length ? `<h3 class="group-title">Sedang dihafal</h3>${learning.map(learningCard).join('')}` : ''}${
      complete.length ? `<h3 class="group-title">Sudah hafal</h3><div class="soft-card">${complete.map(completeRow).join('')}</div>` : ''}</div>`;
}

function ayahGrid(h) {
  const total = surahLength(h.surahNum), done = new Set(h.checkedAyahs), weak = new Set(weakAyahs(h));
  const shown = hkShowAllAyahs ? total : Math.min(total, HK_AYAH_LIMIT);
  let cells = '';
  for (let n = 1; n <= shown; n++) cells += `<i class="${weak.has(n) ? 'weak' : done.has(n) ? 'done' : ''}">${n}</i>`;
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
function recordingList(h) {
  const latest = h.recordings.map((r, i) => ({ r, i })).reverse().slice(0, 3);
  return `<div class="section-head"><h3>Rekaman</h3>${h.recordings.length > 3 ? `<button class="text-btn" data-all-recordings>Lihat semua ${h.recordings.length}</button>` : ''}</div>${
    latest.length ? `<div class="recordings">${latest.map(({ r, i }) => {
      const range = r.from === r.to ? r.from : `${r.from}–${r.to}`;
      return `<div><button class="play-btn" data-play="${i}" aria-label="Putar rekaman ayat ${range}"${r.audioUrl ? '' : ' disabled'}>${icon('play', 18)}</button>
        <div class="recording-info"><b>Ayat ${range}</b><small>${shortDate(r.date)}, ${r.audioUrl ? durationText(r.duration) : 'tanpa suara'}</small>${
          r.audioUrl ? `<audio preload="none" data-rec-url="${escapeHtml(r.audioUrl)}"></audio>` : ''}</div>
        <button class="icon-btn" data-edit="${i}" aria-label="Ubah rentang ayat ${range}">${icon('edit', 19)}</button><button class="icon-btn danger" data-delete="${i}" aria-label="Hapus rekaman ayat ${range}">${icon('trash', 19)}</button></div>`;
    }).join('')}</div>` : '<p class="page-note">Belum ada rekaman. Setor bacaanmu untuk menandai ayat yang hafal.</p>'}`;
}

function hafalanDetailHtml(h) {
  const n = h.surahNum, done = h.checkedAyahs.length, total = surahLength(n), complete = isComplete(h), weak = weakAyahs(h);
  const missing = Array.from({ length: total }, (_, i) => i + 1).filter(x => !h.checkedAyahs.includes(x));
  return `<div class="page-night detail"><button class="icon-btn" data-back aria-label="Kembali ke Hafalanku">${icon('back')}</button><h2>${surahName(n)}</h2>
      <p>${complete ? `Semua ${total} ayat sudah hafal` : done ? `${done} dari ${total} ayat hafal` : `${total} ayat, belum dimulai`}</p>${progressLine(h)}
      <p class="page-note">${h.lastReviewed ? `Terakhir diulang ${relativeDay(h.lastReviewed)}` : done ? 'Belum pernah diulang' : 'Setor ayat pertama untuk mulai'}</p></div>
    <div class="page-sheet"><div class="section-head"><h3>Ayat yang hafal</h3><span>${complete ? 'Semua ayat' : done ? `Belum: ${ayahRanges(missing)}` : 'Belum ada'}</span></div>
      ${ayahGrid(h)}${weak.length ? `<p class="weak-note"><i></i>Ayat ${ayahRanges(weak)} perlu dilatih. Tandanya hilang setelah lancar di Murojaah.</p>` : ''}
      ${recordingList(h)}<button class="text-btn danger wide" data-remove>Hapus surah dari Hafalanku</button></div>
    <div class="dock"><div class="button-row${complete || !done ? ' single' : ''}">${
      complete ? '' : `<button class="${done ? 'btn-secondary' : 'btn-primary'}" data-record="${n}">${icon('plus', 18)}${done ? 'Tambah ayat' : 'Mulai hafalan'}</button>`}${
      done ? `<button class="btn-primary" data-review="${n}">${icon('mic', 18)}Ulangi</button>` : ''}</div></div>`;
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
// Event media tidak naik ke induknya, jadi ditangkap di fase capture
['play', 'pause', 'ended'].forEach(type => document.getElementById('hafalanku-root').addEventListener(type, e => {
  const button = e.target.closest?.('.recordings > div')?.querySelector('[data-play]');
  if (button) button.innerHTML = icon(type === 'play' ? 'pause' : 'play', 18);
}, true));

document.getElementById('hafalanku-root').addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  const d = button.dataset;
  if (d.open) openHafalanDetail(+d.open);
  else if ('back' in d) closeLayer();
  else if ('add' in d) openAddHafalan();
  else if ('login' in d) openAuthModal();
  else if (d.record) openHkRecModal(+d.record);
  else if (d.review) reviewSurah(+d.review);
  else if (d.play) toggleRecordingPlay(button);
  else if (d.edit) openEditSetoranModal(hkDetailSurah, +d.edit);
  else if (d.delete) confirmDeleteSetoran(hkDetailSurah, +d.delete);
  else if ('allAyahs' in d) { hkShowAllAyahs = !hkShowAllAyahs; renderHafalankuList(); }
  else if ('allRecordings' in d) openAllRecordingsModal(hkDetailSurah);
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
      const n = h.surahNum, total = surahLength(n), last = Math.max(0, ...h.checkedAyahs);
      return `<button data-record="${n}"><b>${n}. ${surahName(n)}</b><span>${!last ? 'Mulai dari ayat 1' : last < total ? `Lanjut dari ayat ${last + 1}` : `${total - h.checkedAyahs.length} ayat belum hafal`}</span></button>`;
    }).join('')}</div>`,
    footer: '<button class="btn-secondary" data-other>Mulai surah lain</button>',
    onClick: d => { closePickSheet(); if (d.record) openHkRecModal(+d.record); else openAddSurahModal(); },
  });
}

// Buka Murojaah untuk surah ini
function reviewSurah(n) {
  document.getElementById('hafalanSurahSel').value = n;
  loadSurah();
  startMurojaah();
}
