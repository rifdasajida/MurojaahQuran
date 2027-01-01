// ════════════════════════════════════════════════════════════
//  HALAMAN HAFALANKU: surah yang sedang dihafal, ajakan murojaah, daftar surah, dan detail tiap surah
//  Data, setoran, dan sinkronisasinya ada di app.js.
// ════════════════════════════════════════════════════════════
let hkDetailSurah = null;    // surah yang detailnya terbuka
let hkShowAllAyahs = false;
let hkFrom = 0;              // murojaah dari ayat ini, dipilih di detail
let hkQuery = '';
let hkLoadFailed = false;    // diisi onLoggedIn di app.js
let hkListScroll = 0;
let hkKeepDetail = null;     // surah yang detailnya tetap terbuka setelah layar di atasnya ditutup
const HK_AYAH_LIMIT = 60;

const isComplete = h => h.checkedAyahs.length >= surahLength(h.surahNum);
const percentDone = h => h.checkedAyahs.length / surahLength(h.surahNum) * 100;
const progressLine = h => `<div class="progress-line" aria-hidden="true"><i style="width:${percentDone(h)}%"></i></div>`;

const hafalanNote = h => h.lastReviewed ? `Diulang ${relativeDay(h.lastReviewed)}` : 'Belum diulang';
// Akunnya sudah masuk, tapi hafalannya belum selesai dimuat
const hafalanWaiting = () => !!sbClient && (currentUser ? _hafalankuLoadedFor !== currentUser.id : !!localStorage.getItem('murajaah_logged_in_marker'));

// ── Giliran murojaah ──
// 1. baru disetor seminggu ini dan belum pernah diulang, 2. belum pernah diulang, dari surah paling belakang,
// 3. yang paling lama tidak diulang; yang terakhir ada kelirunya dianggap seminggu lebih lama.
// Yang sudah diulang hari ini paling akhir.
const reviewedToday = h => !!h.lastReviewed && daysSince(h.lastReviewed) < 1;
const lastSetor = h => h.recordings.map(r => r.date || '').sort().at(-1) || '';
const newlyLearned = h => !h.lastReviewed && !!lastSetor(h) && daysSince(lastSetor(h)) <= 7;
function reviewTurn(data = getHafalankuData()) {
  const rank = h => reviewedToday(h) ? 0 : newlyLearned(h) ? 2 : 1;
  const age = h => (h.lastReviewed ? daysSince(h.lastReviewed) : 1e4) + (h.weak?.length ? 7 : 0);
  return data.filter(h => h.checkedAyahs.length).sort((a, b) => rank(b) - rank(a)
    || (rank(a) === 2 ? lastSetor(b).localeCompare(lastSetor(a)) : age(b) - age(a)) || b.surahNum - a.surahNum);
}
const turnReason = h => newlyLearned(h) ? `Baru dihafal ${relativeDay(lastSetor(h))}` : !h.lastReviewed ? 'Belum pernah diulang'
  : daysSince(h.lastReviewed) === 1 ? 'Terakhir diulang kemarin' : `${daysSince(h.lastReviewed)} hari belum diulang`;
// Kartu "Masih ingat lanjutannya?": awal ayat gilirannya, lanjutannya samar. Hilang kalau semua sudah diulang hari ini
function turnCard(data) {
  const h = reviewTurn(data).find(x => !reviewedToday(x));
  if (!h) return '';
  const n = h.surahNum, from = reviewPortion(h).from; // streak.js
  return `<div class="hk-turn"><h3>Masih ingat lanjutannya?</h3><p lang="ar" data-start-of="${n}:${from}">${turnWords(h, from)}</p>
    <div><span><b>${surahName(n)}</b><small>${turnReason(h)}${from > Math.min(...h.checkedAyahs) ? `, mulai ayat ${from}` : ''}</small></span><button class="btn-primary" data-turn-start="${n}">${icon('mic', 18)}Murojaah</button></div></div>`;
}
// Dua kata pertama terlihat. Ayat yang cuma satu dua kata disambung ke ayat hafalan berikutnya.
function turnWords(h, from) {
  const ayahs = SURAHS[h.surahNum]?.ayahs;
  if (!ayahs) { loadTurnWords(h.surahNum); return ''; }
  const words = [];
  for (let n = from; words.length < 4 && h.checkedAyahs.includes(n); n++) words.push(...ayahs[n - 1].words);
  const open = ayahs[from - 1].words.length === 1 || words.length === 2 ? 1 : 2;
  return `${words.slice(0, open).join(' ')} <i aria-hidden="true">${words.slice(open, 4).join(' ')}</i>`;
}
async function loadTurnWords(surah) {
  const loaded = await loadDynamicSurah(surah), line = document.querySelector(`#hafalanku-root [data-start-of^="${surah}:"]`);
  if (!line || line.textContent) return;
  const h = hafalanEntry(surah);
  if (loaded && h) { line.innerHTML = turnWords(h, +line.dataset.startOf.split(':')[1]); return; }
  line.previousElementSibling.textContent = 'Waktunya murojaah'; // ayatnya gagal dimuat
  line.remove();
}

// ── Bagian atas: surah yang sedang dihafal ──
// Surah yang baru selesai hari ini tetap tampil, asal tidak ada surah lain yang sedang dihafal
const finishedToday = data => data.filter(h => isComplete(h) && lastSetor(h).slice(0, 10) === localDateStr()).sort((a, b) => (b.recordings.at(-1)?.date || '').localeCompare(a.recordings.at(-1)?.date || ''))[0];
function learningTop(data) {
  const learning = unfinishedSurah(data), h = learning || finishedToday(data), add = `${icon('plus', 18)}Tambah hafalan`; // streak.js
  const addMain = `<button class="btn-gold" data-goal="add">${add}</button>`;
  if (!h) return `<div class="hk-none"><b>Mau hafal surah apa lagi?</b><small>${data.length} surah sudah kamu hafal.</small></div>${addMain}`;
  const n = h.surahNum, done = h.checkedAyahs.length, total = surahLength(n);
  return `<button class="hk-now" data-open="${n}" aria-label="${surahName(n)}, ${done} dari ${total} ayat. Lihat detail"><span><small>${learning ? 'Sedang dihafal' : 'MasyaAllah, sudah hafal'}</small><b>${surahName(n)}${icon('next', 18)}</b></span><em>${done}<i>/${total} ayat</i></em></button>
    <div class="hk-line" style="--done:${done / total}" aria-hidden="true"><i></i><svg viewBox="0 0 24 24"><polygon points="${STAR_POINTS}"/></svg></div>
    ${learning ? `<button class="btn-gold" data-record="${n}">${done || learnProgress(n) ? `Lanjut ayat ${nextLearnAyah(n)}` : 'Mulai menghafal'}</button><button class="hk-add" data-goal="add">${add}</button>` : addMain}`;
}

// Ajakan masuk untuk tamu yang sudah punya hafalan; di halaman kosong cukup satu baris
const guestNotice = () => currentUser ? '' :
  `<div class="notice"><p><b>Simpan hafalanmu ke akun</b>Supaya tidak hilang kalau ganti HP.</p><button data-login>Masuk</button></div>`;

const hafalanEmpty = () => `<div class="empty-state"><img src="img/hafalan-kosong.svg" width="210" height="231" alt="">
  <h3>Sudah hafal surah apa saja?</h3><p>Surah pendek juga dihitung, ya.</p>
  <button class="btn-primary" data-goal="pick">Pilih surah yang sudah hafal</button><button class="btn-secondary" data-goal="first">Belum ada, mulai menghafal</button></div>`;
const hafalanLoading = () => hkLoadFailed
  ? '<div class="empty-state"><h3>Hafalanmu belum bisa dimuat</h3><p>Cek koneksi kamu, lalu coba lagi.</p><button class="btn-primary" onclick="location.reload()">Coba lagi</button></div>'
  : '<p class="page-note empty" role="status">Memuat hafalanmu…</p>';

// Surah yang belum selesai
function learningRow(h) {
  const n = h.surahNum, done = h.checkedAyahs.length, total = surahLength(n);
  return `<div class="surah-row"><button class="surah-open" data-open="${n}" aria-label="${surahName(n)}, ${done} dari ${total} ayat. Lihat detail"><span><b>${surahName(n)}</b><small>${done} dari ${total} ayat</small>${progressLine(h)}</span></button>
    <button class="pill-btn" data-record="${n}">${done || learnProgress(n) ? `Lanjut ayat ${nextLearnAyah(n)}` : 'Mulai'}</button></div>`;
}
// Surah yang sudah hafal semua
function completeRow(h) {
  const n = h.surahNum;
  return `<div class="surah-row"><button class="surah-open" data-open="${n}" aria-label="${surahName(n)}, semua ayat sudah hafal. Lihat detail">
      <span><b>${surahName(n)}</b><small>${surahLength(n)} ayat. ${hafalanNote(h)}</small></span>${icon('next', 18)}</button></div>`;
}
// Isi "Sudah hafal"; kolom carinya hanya mencari di sini
function completeList(data) {
  const found = reviewTurn(data.filter(h => isComplete(h) && matchesSearch(h.surahNum, hkQuery)));
  return found.length ? `<div class="soft-card">${found.map(completeRow).join('')}</div>` : noResult('Surah tidak ditemukan.');
}
const HK_SEARCH_FROM = 13; // baru perlu dicari kalau surahnya sebanyak ini
function hafalanListHtml(data) {
  if (!data.length) return `<div class="page-night"><h2>Hafalanku</h2><p class="page-note">Ulang ayat yang sudah kamu hafal.</p></div><div class="page-sheet">${hafalanWaiting() ? hafalanLoading() : hafalanEmpty()}</div>`;
  const top = unfinishedSurah(data), learning = data.filter(h => !isComplete(h) && h !== top); // top sudah tampil di bagian atas
  const complete = data.filter(isComplete).length, searching = complete >= HK_SEARCH_FROM;
  if (!searching) hkQuery = '';
  return `<div class="page-night hk-pattern"><h2>Hafalanku</h2>${learningTop(data)}</div>
    <div class="page-sheet">${turnCard(data)}${
      learning.length ? `<div class="section-head"><h3>Sedang dihafal juga</h3></div><div class="soft-card">${learning.map(learningRow).join('')}</div>` : ''}${
      complete ? `<div class="section-head"><h3>Sudah hafal</h3><span>${complete} surah</span></div>${searching ? searchBox(hkQuery) : ''}<div data-list>${completeList(data)}</div>` : ''}${guestNotice()}</div>`;
}

function ayahGrid(h) {
  const total = surahLength(h.surahNum), done = new Set(h.checkedAyahs);
  const shown = hkShowAllAyahs ? total : Math.min(total, HK_AYAH_LIMIT);
  let cells = '';
  for (let n = 1; n <= shown; n++) cells += done.has(n) ? `<button class="done" data-at="${n}" aria-pressed="${n === hkFrom}" aria-label="Murojaah dari ayat ${n}">${n}</button>` : `<i>${n}</i>`;
  return `<div class="ayah-grid" role="group" aria-label="Sudah hafal ayat ${ayahRanges(h.checkedAyahs) || 'belum ada'}">${cells}</div>${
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
    }).join('')}</div>` : '<p class="page-note">Belum ada rekaman.</p>'}`;
}

function hafalanDetailHtml(h) {
  const n = h.surahNum, done = h.checkedAyahs.length, total = surahLength(n), complete = isComplete(h);
  const missing = Array.from({ length: total }, (_, i) => i + 1).filter(x => !h.checkedAyahs.includes(x));
  return `<div class="page-night detail"><div class="night-title"><button class="icon-btn" data-back aria-label="Kembali ke Hafalanku">${icon('back')}</button><button class="ghost-btn" data-read>${icon('show', 18)}Baca ayatnya</button></div><h2>${surahName(n)}</h2>
      <p>${complete ? `Semua ${total} ayat sudah hafal` : done ? `${done} dari ${total} ayat hafal` : `${total} ayat, belum dimulai`}</p>${progressLine(h)}
      <p class="page-note">${h.lastReviewed ? `Terakhir diulang ${relativeDay(h.lastReviewed)}` : done ? 'Belum pernah diulang' : 'Setor ayat pertama untuk mulai'}</p></div>
    <div class="page-sheet"><div class="section-head"><h3>Ayat yang hafal</h3><span>${complete ? 'Semua ayat' : done ? `Belum: ${ayahRanges(missing)}` : 'Belum ada'}</span></div>
      ${ayahGrid(h)}
      ${recordingList(h)}<button class="text-btn danger wide" data-remove>Hapus surah dari Hafalanku</button></div>
    <div class="dock"><div class="button-row${done && !complete ? '' : ' single'}">${
      done ? `<button class="${complete ? 'btn-primary' : 'btn-secondary'}" data-review="${n}">${icon('mic', 18)}Murojaah${hkFrom ? ` dari ayat ${hkFrom}` : ''}</button>` : ''}${
      complete ? '' : `<button class="btn-primary" data-record="${n}">${done || learnProgress(n) ? `Lanjut ayat ${nextLearnAyah(n)}` : 'Mulai menghafal'}</button>`}</div></div>`;
}

function renderHafalankuList() {
  const root = document.getElementById('hafalanku-root');
  const data = getHafalankuData();
  const entry = hkDetailSurah && data.find(h => h.surahNum === hkDetailSurah);
  if (!entry) hkDetailSurah = null;
  if (!entry?.checkedAyahs.includes(hkFrom)) hkFrom = 0;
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
  hkFrom = 0;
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
  else if (d.goal) startGoal({ kind: d.goal });
  else if (d.turnStart) reviewSurah(+d.turnStart, { from: reviewPortion(hafalanEntry(+d.turnStart)).from });
  else if ('read' in d) openQuran(hkDetailSurah, hkFrom || 1);
  else if (d.at) { hkFrom = hkFrom === +d.at ? 0 : +d.at; renderHafalankuList(); }
  else if ('login' in d) openAuthModal();
  else if (d.record) openLearning(+d.record); // hafal.js
  else if (d.review) reviewSurah(+d.review, { from: hkFrom || 1 }); // murojaah.js
  else if (d.play) toggleRecordingPlay(button);
  else if (d.askReview) askReviewFor(hkDetailSurah, +d.askReview); // simak.js
  else if (runReviewAction(button)) return;
  else if (d.edit) openEditSetoranModal(hkDetailSurah, +d.edit);
  else if (d.delete) confirmDeleteSetoran(hkDetailSurah, +d.delete);
  else if ('allAyahs' in d) { hkShowAllAyahs = !hkShowAllAyahs; renderHafalankuList(); }
  else if ('remove' in d) removeHafalanSurah(hkDetailSurah);
});

document.getElementById('hafalanku-root').addEventListener('input', e => {
  if (!e.target.matches('.search-box')) return;
  hkQuery = e.target.value;
  document.querySelector('#hafalanku-root [data-list]').innerHTML = completeList(getHafalankuData());
});

// ── Menambah hafalan: masuk dulu, lalu lanjut ke tujuan semula ──
// goal = { kind: 'pick' | 'first' | 'add' | 'keep', dan isinya untuk 'keep' }
const GOAL_KEY = 'murajaah_tujuan'; // diingat selama pindah ke halaman Google
const GOAL_MINUTES = 15;
let guestAllowed = false; // memilih "Lanjut tanpa masuk", tidak ditanya lagi sampai aplikasinya dibuka ulang
const GOALS = { pick: () => openPicker(), first: () => openFirstSurah(), add: openAddSheet, keep: keepAyahs };
function startGoal(goal, after) {
  const go = () => { GOALS[goal.kind](goal); after?.(); };
  if (currentUser || guestAllowed) { go(); return; }
  let left = true; // ditutup tanpa memilih
  openPickSheet({
    title: 'Masuk dulu, yuk', note: 'Biar hafalanmu tersimpan dan nggak hilang kalau ganti HP.', body: '<div class="sheet-gap"></div>',
    footer: `<button class="auth-google-btn" data-google>${document.querySelector('#auth-google-btn svg').outerHTML}Masuk dengan Google</button><button class="text-btn wide quiet" data-guest>Lanjut tanpa masuk</button>`,
    onClose: () => { if (left) after?.(); },
    onClick: (d, button) => {
      left = false;
      if ('google' in d) {
        localStorage.setItem(GOAL_KEY, JSON.stringify({ ...goal, at: Date.now() }));
        button.disabled = true;
        button.textContent = 'Menghubungkan…';
        doGoogleLogin();
      } else { guestAllowed = true; closePickSheet(); go(); }
    },
  });
}
// Dipanggil onLoggedIn setelah hafalan akunnya dimuat. guest = hafalan yang dicatat sebelum masuk
function afterLogin(guest) {
  let goal = null;
  try { goal = JSON.parse(localStorage.getItem(GOAL_KEY)); } catch (e) {}
  localStorage.removeItem(GOAL_KEY);
  const resume = () => {
    if (!goal || !GOALS[goal.kind] || Date.now() - goal.at > GOAL_MINUTES * 6e4 || document.querySelector('.night-screen.open, .streak-screen.open')) return;
    navTo('hafalanku');
    GOALS[goal.kind](goal);
  };
  const missing = guest.filter(g => g.checkedAyahs.some(a => !hafalanEntry(g.surahNum)?.checkedAyahs.includes(a)));
  if (!missing.length || document.querySelector('.night-screen.open, .streak-screen.open, .pick-sheet.open')) { resume(); return; }
  // Akunnya sudah punya hafalan sendiri: tanya dulu, karena bisa saja dicatat orang lain di HP yang sama
  const names = missing.map(g => surahName(g.surahNum));
  openPickSheet({
    title: 'Masukkan hafalan tadi ke akunmu?', note: 'Dicatat di sini sebelum kamu masuk.',
    body: `<div class="keep-card"><i>${icon('plus', 24)}</i><span><b>${names.length > 3 ? `${names.length} surah` : names.join(', ')}</b><small>${missing.reduce((sum, g) => sum + g.checkedAyahs.length, 0)} ayat</small></span></div>`,
    footer: '<div class="button-row wide-right"><button class="btn-secondary" data-no>Nggak usah</button><button class="btn-primary" data-yes>Masukkan</button></div>',
    onClose: resume,
    onClick: d => {
      if ('yes' in d) {
        saveHafalankuData(mergeHafalanku(getHafalankuData(), missing));
        renderHafalankuList();
        refreshBeranda();
        showToast('Sudah masuk ke akunmu');
      }
      closePickSheet();
    },
  });
}

function openAddSheet() {
  openPickSheet({
    title: 'Tambah hafalan',
    body: `<div class="choice-list">${choiceRow('data-goal="first"', 'sound', 'Hafalkan surah baru', 'Dibimbing ayat demi ayat')}${choiceRow('data-goal="pick"', 'check', 'Tandai yang sudah hafal', 'Langsung masuk Hafalanku')}</div>`,
    onClick: d => { closePickSheet(); GOALS[d.goal](); },
  });
}
// Ayat yang baru dimurojaah dan belum tercatat. after dijalankan setelah lembarnya selesai, apa pun pilihannya
function openKeepSheet({ surah, ayahs, weak }, after) {
  const all = ayahs.length === surahLength(surah), some = !!memorizedEntry(surah);
  let next = after;
  openPickSheet({
    title: some ? `Tambah ${ayahs.length} ayat ke Hafalanku?` : 'Masukkan ke Hafalanku?',
    body: `<div class="keep-card"><i>${icon('plus', 24)}</i><span><b>${surahName(surah)}</b><small>${all ? `Semua ${ayahs.length} ayat` : `Ayat ${ayahRanges(ayahs)}`}</small></span></div>`,
    footer: '<div class="button-row wide-right"><button class="btn-secondary" data-no>Nanti saja</button><button class="btn-primary" data-yes>Masukkan</button></div>',
    onClose: () => next?.(),
    onClick: d => {
      if ('yes' in d) next = null;
      closePickSheet();
      if ('yes' in d) startGoal({ kind: 'keep', surah, ayahs, weak }, after);
    },
  });
}
function keepAyahs({ surah, ayahs, weak }) {
  markMemorized([{ surah, ayahs, weak }], true);
  showToast(`${surahName(surah)} masuk Hafalanku`);
}

// ── Layar pilih surah ──
const PICK_JUZ = [[78, 30], [67, 29], [58, 28], [52, 27], [46, 26], [42, 25], [40, 24], [37, 23], [34, 22], [30, 21], [28, 20], [26, 19], [23, 18], [21, 17], [19, 16], [17, 15], [15, 14], [13, 13], [12, 12], [10, 11], [9, 10], [8, 9], [7, 8], [6, 7], [5, 6], [4, 4], [3, 3], [1, 1]];
const juzOfSurah = n => PICK_JUZ.find(([first]) => n >= first)[1]; // juz tempat surahnya mulai
const pickRoot = document.getElementById('pick-screen');
let picking = null; // { query, on: Map surah → sampai ayat, earlier: surah yang pernah disetor di versi lama }
const pickPage = (title, body, foot) => `<div class="night-head"><button class="icon-btn" data-close aria-label="Kembali">${icon('back')}</button><b>${title}</b></div>
  <div class="page-sheet pick-list">${body}</div><div class="pick-foot">${foot}</div>`;

async function openPicker() {
  picking = { query: '', on: new Map(), earlier: [] };
  const mine = picking;
  openNightScreen('pick-screen', () => { picking = null; closePickSheet(); });
  pickRoot.innerHTML = pickPage('Surah mana yang sudah hafal?', `${searchBox('')}<div data-list>${pickerRows()}</div>`, `<p role="status" data-count></p><button class="btn-primary" data-save>Simpan ke Hafalanku</button>`);
  paintPickCount();
  pickRoot.querySelector('[data-close]').focus({ preventScroll: true });
  if (!currentUser || getHafalankuData().length) return;
  // User lama yang hafalannya masih kosong: setoran di versi lama langsung tercentang
  const { data } = await sbClient.from('setoran').select('surah_num, ayat_dari, ayat_ke').eq('user_id', currentUser.id).then(r => r, () => ({}));
  if (picking !== mine || !data?.length) return;
  data.forEach(r => {
    const n = +r.surah_num, to = Math.min(+r.ayat_ke || 0, surahLength(n));
    if (!to || mine.on.has(n) && !mine.earlier.includes(n)) return;
    if (!mine.earlier.includes(n)) mine.earlier.push(n);
    mine.on.set(n, Math.max(mine.on.get(n) || 0, to));
  });
  paintPicker();
}
function pickerRows() {
  const { query, on, earlier } = picking, groups = new Map(), first = query ? [] : earlier;
  if (first.length) groups.set(0, first);
  for (let juz = 30; juz; juz--) groups.set(juz, []);
  for (let n = 114; n; n--) {
    const h = hafalanEntry(n);
    if (!first.includes(n) && !(h && isComplete(h)) && matchesSearch(n, query)) groups.get(juzOfSurah(n)).push(n);
  }
  const row = n => {
    const to = on.get(n), total = surahLength(n), done = memorizedEntry(n)?.checkedAyahs.length;
    return `<div class="pick-part"><button class="pick-row multi" data-surah="${n}" aria-pressed="${!!to}"><i>${icon('check', 16)}</i><span><b>${n}. ${surahName(n)}</b>${to ? '' : `<small>${done ? `${done} dari ` : ''}${total} ayat</small>`}</span></button>${
      to ? `<button data-part="${n}" aria-label="${surahName(n)}, ubah ayat yang dihafal">${to === total ? `Semua ${to} ayat` : to === 1 ? 'Ayat 1' : `Ayat 1 sampai ${to}`}${icon('down', 15)}</button>` : ''}</div>`;
  };
  return [...groups].filter(([, list]) => list.length).map(([juz, list]) => `<div class="section-head"><h3>${juz ? `Juz ${juz}` : 'Pernah kamu setor'}</h3>${
    query || !juz ? '' : `<button class="text-btn" data-all="${juz}">${list.every(n => on.has(n)) ? 'Kosongkan' : 'Pilih semua'}</button>`}</div>${list.map(row).join('')}`).join('') || noResult('Surah tidak ditemukan.');
}
function paintPickCount() {
  const count = picking.on.size, ayahs = [...picking.on.values()].reduce((a, b) => a + b, 0);
  pickRoot.querySelector('[data-count]').innerHTML = count ? `<b>${count} surah</b>, ${ayahs} ayat` : 'Belum ada yang dipilih';
  pickRoot.querySelector('[data-save]').disabled = !count;
}
function paintPicker() {
  redraw(pickRoot.querySelector('[data-list]'), pickerRows());
  paintPickCount();
}
function openPartSheet(n) {
  openPickSheet({
    title: 'Hafal sampai ayat berapa?', note: surahName(n),
    body: `<div class="number-grid">${Array.from({ length: surahLength(n) }, (_, i) => `<button data-to="${i + 1}" aria-pressed="${picking.on.get(n) === i + 1}">${i + 1}</button>`).join('')}</div>`,
    onClick: d => { picking.on.set(n, +d.to); closePickSheet(); paintPicker(); },
  });
  document.querySelector('#pick-sheet [data-to][aria-pressed=true]')?.scrollIntoView({ block: 'center' });
}
function savePicked() {
  const marks = [...picking.on].map(([surah, to]) => ({ surah, ayahs: Array.from({ length: to }, (_, i) => i + 1) }));
  const ayahs = marks.reduce((sum, m) => sum + m.ayahs.length, 0), picked = new Set(picking.on.keys());
  markMemorized(marks);
  const first = reviewTurn().find(h => picked.has(h.surahNum)).surahNum;
  showFinish(pickRoot, {
    art: shamsa({ total: marks.length, inside: `<strong>${marks.length}</strong><em>surah</em>` }),
    kicker: 'MasyaAllah', title: 'Hafalanmu sudah<br>tercatat', note: `Yuk, jaga ${ayahs} ayat ini bareng\u2011bareng`,
    buttons: [[`Murojaah ${surahName(first)}`, () => reviewSurah(first, { from: reviewPortion(hafalanEntry(first)).from })], ['Nanti dulu', closeLayer]],
  });
}

// Belum punya hafalan: mulai dari surah pendek
const EASY_SURAHS = [114, 113, 112, 108, 103, 1];
function openFirstSurah() {
  const list = EASY_SURAHS.filter(n => !hafalanEntry(n));
  if (!list.length) { chooseOther(); return; }
  picking = { first: list[0] };
  openNightScreen('pick-screen', () => { picking = null; closePickSheet(); });
  paintFirstSurah();
  pickRoot.querySelector('[data-close]').focus({ preventScroll: true });
}
function paintFirstSurah() {
  const { first } = picking, list = EASY_SURAHS.filter(n => !hafalanEntry(n));
  if (!list.includes(first)) list.unshift(first);
  redraw(pickRoot, pickPage('Mau mulai dari surah apa?', `${list.map(n => `<button class="pick-row" data-first="${n}" aria-pressed="${n === first}"><span><b>${n}. ${surahName(n)}</b><small>${surahLength(n)} ayat</small></span><i>${icon('check', 16)}</i></button>`).join('')}<button class="text-btn wide" data-other>Pilih surah lain</button>`,
    `<button class="btn-primary" data-learn="${first}">Mulai menghafal ${surahName(first)}</button>`));
}
// Surah yang sudah ada di Hafalanku dilanjutkan, bukan ditambah lagi
function chooseOther() {
  openSurahSheet(picking?.first, n => {
    if (picking) { picking.first = n; paintFirstSurah(); } else learnSurah(n);
  });
}
function learnSurah(n) {
  if (hafalanEntry(n)) openLearning(n); else doAddHafalanSurah(n); // hafal.js
}

pickRoot.addEventListener('input', e => {
  picking.query = e.target.value;
  pickRoot.querySelector('[data-list]').innerHTML = pickerRows();
});
pickRoot.addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  const d = button.dataset, n = +d.surah;
  if ('close' in d) closeLayer();
  else if (n) { if (!picking.on.delete(n)) picking.on.set(n, surahLength(n)); paintPicker(); }
  else if (d.part) openPartSheet(+d.part);
  else if (d.all) {
    const list = [...button.parentElement.parentElement.querySelectorAll('[data-surah]')].map(b => +b.dataset.surah).filter(x => juzOfSurah(x) === +d.all && !picking.earlier.includes(x));
    const clear = list.every(x => picking.on.has(x));
    list.forEach(x => { if (clear) picking.on.delete(x); else if (!picking.on.has(x)) picking.on.set(x, surahLength(x)); });
    paintPicker();
  }
  else if ('save' in d) savePicked();
  else if (d.first) { picking.first = +d.first; paintFirstSurah(); }
  else if ('other' in d) chooseOther();
  else if (d.learn) learnSurah(+d.learn);
});
