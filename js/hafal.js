// ════════════════════════════════════════════════════════════
//  MENGHAFAL: dengar 3 kali, baca 5 kali, cek hafalan, lalu murojaah gabungan
//  Penilaian bacaannya (judgeReading) dan penyimpanan hafalannya (addRecording) ada di app.js.
// ════════════════════════════════════════════════════════════
const LEARN_KEY = 'murajaah_menghafal'; // { surah: { from, to, ayah, step } }
const LEARN_TIMES = { dengar: 3, baca: 5 };
const LEARN_MAX = 20;       // ayat sekali jalan; lebih dari ini murojaah akhirnya terlalu panjang
const LEARN_LETTERS = 120;  // saran jumlah ayat: total hurufnya kira-kira segini
const LEARN_JOIN = 5;       // murojaah di tengah jalan menggabungkan ayat terakhir sebanyak ini
const learnRoot = document.getElementById('hafal-session');
const LEARN_QUIET = 2;      // sesi mikrofon tanpa suara sebelum dianggap selesai

// learn.step: 'pilih' | 'dengar' | 'baca' | 'cek' | 'gabung' | 'setor' (langsung setor, tanpa belajar dulu)
// learn.back: langkah sebelum setor. learn.edit: rentang sebelum 'Ubah ayat' dibuka
// learn.take: satu kali membaca lewat mikrofon, phase 'wait' | 'live' | 'done'
let learn = null;
let learnMic = true; // false = "Tanpa Mic", berlaku sampai halamannya ditutup
let learnTimer = null;
// Satu pemutar dipakai terus: di iPhone, pemutar baru tidak boleh bunyi tanpa ketukan
const learnAudio = new Audio();

// ── Progres yang diingat ──
const learnSaved = () => { try { return JSON.parse(localStorage.getItem(LEARN_KEY)) || {}; } catch (e) { return {}; } };
function rememberLearning(surah, progress) {
  const all = learnSaved();
  if (progress) all[surah] = progress; else delete all[surah];
  localStorage.setItem(LEARN_KEY, JSON.stringify(all));
}
const learnChecked = surah => hafalanEntry(surah)?.checkedAyahs || [];
// Progres yang masih berlaku: belum semua ayatnya masuk hafalan
function learnProgress(surah) {
  const saved = learnSaved()[surah], checked = learnChecked(surah);
  return saved && Array.from({ length: saved.to - saved.from + 1 }, (_, i) => saved.from + i).some(n => !checked.includes(n)) ? saved : null;
}
function firstUnlearned(surah) {
  const checked = learnChecked(surah);
  return Array.from({ length: surahLength(surah) }, (_, i) => i + 1).find(n => !checked.includes(n)) || 1;
}
// Ayat yang akan dibuka kalau lanjut menghafal, untuk label tombol di Hafalanku
const nextLearnAyah = surah => learnProgress(surah)?.ayah || firstUnlearned(surah);

// ── Buka dan tutup ──
// ayah diisi kalau mau mengulang ayat tertentu, misalnya dari hasil simakan
function openLearning(surah, ayah) {
  learn = newLearning(surah, hkDetailSurah === surah, ayah);
  openNightScreen('hafal-session', learningClosed);
  loadLearning();
}
function newLearning(surah, detail, ayah) {
  const from = ayah || firstUnlearned(surah), saved = !ayah && learnProgress(surah);
  if (!saved && !ayah) rememberLearning(surah);
  localStorage.setItem('murajaah_hafal_terakhir', surah); // pilihan awal di Ulang Audio
  return { surah, detail, from, to: from, ayah: from, resume: 'dengar', again: !!ayah, ...(saved && { ...saved, resume: saved.step, saved: true }), step: 'pilih', times: 0, peek: new Set(), read: new Set() };
}
async function loadLearning() {
  const l = learn;
  l.state = 'load';
  renderLearning();
  document.querySelector('#hafal-session [data-back]').focus({ preventScroll: true });
  const loaded = await loadDynamicSurah(l.surah).catch(() => null);
  if (learn !== l) return;
  l.state = loaded?.ayahs?.length ? 'ready' : 'fail';
  if (l.state === 'ready') {
    l.ayahs = loaded.ayahs;
    l.words = sambungRefWords(loaded);
    if (!l.saved && !l.again) suggestTo();
  }
  renderLearning();
}
function learningClosed() {
  const { surah, detail, read } = learn;
  stopLearning();
  learn = null;
  if (detail) hkKeepDetail = surah;
  activityNote = read.size ? `${read.size} ayat ${surahName(surah)} sudah dibaca` : '';
  // Setelah navTo selesai, kecuali halaman streak muncul
  queueMicrotask(() => {
    if (document.querySelector('.streak-screen.open')) return;
    document.querySelector(`#hafalanku-root [data-record="${surah}"], #hafalanku-root [data-review="${surah}"]`)?.focus({ preventScroll: true });
  });
}
function stopLearning() {
  clearTimeout(learnTimer);
  learn.playing = false;
  learnAudio.pause();
  const take = learn.take;
  if (take && take.phase !== 'done') { stopTake(take); learn.take = null; }
}

// ── Rentang ayat ──
function suggestTo() {
  const { surah, from, ayahs } = learn, known = learnChecked(surah).length >= ayahs.length ? [] : learnChecked(surah);
  const letters = n => ayahs[n - 1].words.join('').replace(/[^\u0621-\u063A\u0641-\u064A\u0671]/g, '').length;
  let to = from, sum = letters(from);
  while (to < ayahs.length && to - from < 4 && !known.includes(to + 1) && sum + letters(to + 1) <= LEARN_LETTERS) sum += letters(++to);
  const cut = to - from < 4 && to < ayahs.length && !known.includes(to + 1);
  Object.assign(learn, { to, note: cut ? `Ayatnya cukup panjang, mulai dari ${to - from + 1} ayat dulu atau bisa disesuaikan sesuai keinginanmu ya.` : '' });
}
function setLearnRange(side, raw) {
  const value = Math.min(learn.ayahs.length, Math.max(1, parseInt(raw) || learn[side]));
  learn[side] = value;
  learn.note = '';
  if (side === 'from' && learn.to < value && learn.step === 'pilih') suggestTo();
  if (side === 'to' && value < learn.from) learn.from = value;
  if (learn.step === 'setor') { // setoran boleh sepanjang apa pun, dan progres belajarnya tetap
    if (side === 'from' && learn.to < value) learn.to = value;
    learn.ayah = learn.to;
    paintSetorRange(side);
    return;
  }
  if (learn.to - learn.from >= LEARN_MAX) {
    if (side === 'from') learn.to = value + LEARN_MAX - 1; else learn.from = value - LEARN_MAX + 1;
    learn.note = `Paling banyak ${LEARN_MAX} ayat sekali jalan.`;
  }
  rememberLearning(learn.surah);
  Object.assign(learn, { ayah: learn.from, resume: 'dengar', saved: false });
  // Tombol di bawah tidak dibuat ulang: ketukan yang sekaligus menutup keyboard harus tetap kena
  const next = document.createElement('div');
  next.innerHTML = learnStartHtml();
  redraw(learnRoot.querySelector('.learn-list'), next.querySelector('.learn-list').innerHTML);
  learnRoot.querySelector('[data-begin]').textContent = next.querySelector('[data-begin]').textContent;
}

// ── Langkah ──
// Ayat pertama murojaah: beberapa ayat terakhir, atau semuanya di akhir
const joinFrom = l => l.step === 'setor' || l.ayah === l.to ? l.from : Math.max(l.from, l.ayah - LEARN_JOIN + 1);
const isLastCheck = l => l.step === 'setor' || l.ayah === l.to && (l.step === 'gabung' || l.from === l.to);
const isJoined = l => l.step === 'gabung' || l.step === 'setor'; // beberapa ayat sekaligus
const checkRange = l => [isJoined(l) ? joinFrom(l) : l.ayah, l.ayah];

function goLearn(step, play = true) {
  stopLearning();
  Object.assign(learn, { step, times: 0, audioError: false, take: null, micNote: '', saveFailed: false, peek: new Set() });
  if (step !== 'pilih' && step !== 'setor') {
    const { surah, from, to, ayah } = learn;
    learn.saved = true;
    learn.resume = step;
    rememberLearning(surah, { from, to, ayah, step });
  }
  renderLearning(true);
  if (step === 'dengar' && play) playLearnAyah();
  document.querySelector('#hafal-session .learn-main')?.focus({ preventScroll: true });
}
function nextLearn() {
  if (isLastCheck(learn)) { saveLearned(); return; }
  if (learn.step === 'cek' && learn.ayah > learn.from) return goLearn('gabung');
  learn.ayah++;
  goLearn('dengar');
}
function backLearn() {
  const { step } = learn;
  if (step === 'setor') leaveSetor();
  else if (step === 'pilih') closeLayer();
  else if (step === 'dengar') goLearn('pilih');
  else if (step === 'baca') goLearn('dengar', false);
  else goLearn(step === 'cek' ? 'baca' : 'cek');
}

// ── Langsung setor ──
function startSetor() {
  const { step, from, to, ayah, resume, saved, times, note } = learn;
  learn.back = { step, from, to, ayah, resume, saved, times, note };
  learn.ayah = to;
  goLearn('setor');
}
// Kembali: tutup 'Ubah ayat' dulu, lalu ke langkah belajar yang tadi
function leaveSetor() {
  if (learn.edit) { Object.assign(learn, learn.edit, { edit: null }); renderLearning(); learnRoot.querySelector('.learn-main').focus({ preventScroll: true }); return; }
  const { step, times, ...back } = learn.back;
  Object.assign(learn, back, { back: null });
  goLearn(step, false);
  learn.times = times;
  renderLearning();
}
function editSetor() {
  const { from, to, ayah } = learn;
  Object.assign(learn, { edit: { from, to, ayah }, peek: new Set(), micNote: '' });
  renderLearning();
  learnRoot.querySelector('.result-sheet button').focus({ preventScroll: true });
}

// ── Dengar 3 kali ──
function playLearnAyah() {
  const l = learn, url = getAudioUrl(l.surah, l.ayah);
  clearTimeout(learnTimer);
  if (l.times >= LEARN_TIMES.dengar) l.times = 0;
  Object.assign(l, { playing: true, audioError: false });
  if (learnAudio.src !== url) learnAudio.src = url; else learnAudio.currentTime = 0;
  learnAudio.play().catch(e => {
    if (learn !== l || !l.playing || e.name === 'AbortError') return;
    l.playing = false;
    if (e.name !== 'NotAllowedError') l.audioError = true;
    renderLearning();
  });
  renderLearning();
}
learnAudio.addEventListener('ended', () => {
  const l = learn;
  if (!l?.playing || l.step !== 'dengar') return;
  l.times++;
  const more = l.times < LEARN_TIMES.dengar;
  if (!more) l.playing = false;
  renderLearning();
  learnTimer = setTimeout(() => { if (more) playLearnAyah(); else goLearn('baca'); }, more ? 700 : 900);
});
learnAudio.addEventListener('error', () => { if (learn?.playing) { reportProblem('Audio gagal dimuat', learnAudio.error, 'hafalan'); Object.assign(learn, { playing: false, audioError: true }); renderLearning(); } });
// Dijeda dari luar, misalnya telepon masuk
learnAudio.addEventListener('pause', () => { if (learn?.playing && !learnAudio.ended && learnAudio.currentTime > 0) { learn.playing = false; renderLearning(); } });

function countLearnRead() {
  if (learn.times >= LEARN_TIMES.baca) return;
  learn.times++;
  renderLearning();
  if (learn.times >= LEARN_TIMES.baca) learnTimer = setTimeout(() => goLearn('cek'), 650);
}

// ── Membaca lewat mikrofon ──
// Merekam sambil mengecek bacaan. Di sebagian HP Android pengenal suaranya ditolak selama kita merekam, karena
// perekaman biasa memakai mode telepon yang mengunci mikrofon. Tanpa pengolah suara, mikrofonnya bisa dipakai berdua
// (developer.android.com/media/platform/sharing-audio-input). Kalau tetap ditolak, bacaannya dicek tanpa direkam.
const MIC_NORMAL = 0, MIC_SHARED = 1, MIC_SOLO = 2;
const MIC_WAY_NAMES = ['rekam biasa', 'rekam berbagi', 'tanpa rekaman']; // untuk laporan masalah
const MIC_WAY_KEY = 'murajaah_mic_berbagi';
const MIC_SOLO_DAYS = 30; // sesudah itu merekam dicoba lagi: Android atau Chrome-nya mungkin sudah diperbarui
// Tersimpan '1' = berbagi, atau tanggal terakhir terbukti hanya bisa tanpa rekaman
let micWay = (saved => saved === '1' ? MIC_SHARED : Date.now() - Date.parse(saved) < MIC_SOLO_DAYS * 864e5 ? MIC_SOLO : MIC_NORMAL)(localStorage.getItem(MIC_WAY_KEY));
let micRefused = false; // pengenal suaranya pernah ditolak selama kita merekam
const MIC_FREE_MS = 500; // jeda sampai mikrofonnya benar-benar dilepas perekam, makin lama tiap ditolak lagi
const MIC_START_MS = 4000; // pengenal suara yang tidak menjawab selama ini dianggap ditolak
async function startTake() {
  stopLearning();
  const l = learn, [from, to] = checkRange(l);
  const first = l.words.findIndex(w => w.ayahN === from);
  let end = first;
  while (l.words[end] && l.words[end].ayahN <= to) end++;
  const take = l.take = { phase: 'wait', first, end, cursor: first, shown: first, marks: [], interim: '', quiet: 0 };
  Object.assign(l, { peek: new Set(), micNote: '', saveFailed: false });
  if (!(window.SpeechRecognition || window.webkitSpeechRecognition)) { reportProblem('Mikrofon gagal', 'pengenal suara tidak ada di browser ini', 'hafalan'); endTake(take, 'Browser ini belum mendukung pengenalan suara. Pakai Chrome atau Safari, atau pilih Tanpa Mic.'); return; }
  renderLearning();
  // Murojaah terakhir sekalian direkam untuk riwayat setoran. Rekam dulu, baru dengarkan:
  // kalau dibalik, kata pertama sering tidak tertangkap.
  if (isLastCheck(l) && micWay !== MIC_SOLO) await startTakeRecorder(take, micWay);
  if (l.take === take && learn === l) listenTake(take);
}
const takeOn = take => learn?.take === take && take.phase !== 'done';
async function startTakeRecorder(take, way) {
  take.way = way;
  let stream = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: way === MIC_SHARED ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : true });
    if (!takeOn(take)) throw new Error('sudah dihentikan');
    take.stream = stream;
    const recorder = new MediaRecorder(stream), chunks = [], began = Date.now();
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    take.recording = new Promise(done => {
      recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        done({ blob: recordedBlob(recorder, chunks), seconds: Math.round((Date.now() - began) / 1000) });
      };
    });
    recorder.start();
    take.recorder = recorder;
  } catch (e) { // tanpa rekaman pun bacaannya tetap dicek
    stream?.getTracks().forEach(t => t.stop());
    take.recording = null;
    if (takeOn(take)) reportProblem('Rekaman gagal dimulai', e, MIC_WAY_NAMES[way]);
  }
}
function stopTakeRecorder(take) {
  if (take.recorder && take.recorder.state !== 'inactive') take.recorder.stop();
}
// Lepas mikrofon dari perekam, lalu dengarkan lagi dengan cara berikutnya.
// busy = pengenal suaranya ditolak, bukan cuma tidak mendengar apa-apa
async function nextMicWay(take, busy) {
  const begun = take.cursor > take.first; // sudah membaca: jangan rekam setengahnya
  const way = !begun && take.way === MIC_NORMAL && /Android/i.test(navigator.userAgent) ? MIC_SHARED : MIC_SOLO;
  reportProblem(busy ? 'Mikrofon bentrok saat merekam' : 'Suara tidak terdengar saat merekam', `${MIC_WAY_NAMES[take.way]}, lalu ${MIC_WAY_NAMES[way]}${begun ? ', di tengah bacaan' : ''}`, 'hafalan');
  Object.assign(take, { recording: null, way, busy: busy && !begun, fails: 0, phase: 'wait' });
  // Ingat sekarang, bukan setelah berhasil: kalau cara berikutnya gagal juga, ketukan selanjutnya tidak mengulang dari awal
  if (busy && !begun) { micRefused = true; micWay = way; }
  renderLearning();
  stopTakeRecorder(take);
  take.stream?.getTracks().forEach(t => t.stop());
  learnTimer = setTimeout(async () => {
    if (way === MIC_SHARED && takeOn(take)) await startTakeRecorder(take, way);
    if (takeOn(take)) listenTake(take);
  }, MIC_FREE_MS);
}
function stopTake(take) {
  const r = take.rec;
  take.rec = null;
  if (r) try { r.abort(); } catch (e) {}
  stopTakeRecorder(take);
}

function listenTake(take) {
  const r = take.rec = new (window.SpeechRecognition || window.webkitSpeechRecognition)();
  let lastFinal = -1, heard = false, problem = '', reason, denied = false, startedAt, retry = false;
  r.lang = 'ar-SA';
  r.continuous = !_isMobile && !_isSafari; // hasil ganda di HP dan Safari kalau terus-menerus
  r.interimResults = true;
  r.maxAlternatives = 3;
  // Baru persilakan membaca setelah mikrofonnya benar-benar menyala
  const ready = () => { if (take.rec === r && take.phase === 'wait') { take.phase = 'live'; renderLearning(); } };
  r.onaudiostart = ready;
  r.onstart = () => { startedAt = Date.now(); setTimeout(ready, 1000); }; // kalau browsernya tidak memberi tahu lewat audiostart
  r.onresult = e => {
    if (take.rec !== r || !takeOn(take)) return;
    take.phase = 'live';
    heard = true;
    take.quiet = take.fails = 0;
    take.busy = false;
    if (take.way === MIC_SOLO && take.cursor === take.first) micWay = MIC_SOLO; // tadi hening terus selama direkam
    if (micRefused && isLastCheck(learn)) {
      micRefused = false;
      try { localStorage.setItem(MIC_WAY_KEY, micWay === MIC_SHARED ? '1' : new Date().toISOString()); } catch (err) {}
    }
    take.interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i];
      if (!res.isFinal) take.interim += res[0].transcript + ' ';
      else if (i > lastFinal) { lastFinal = i; hearFinal(take, [...res].map(a => a.transcript)); }
    }
    afterHeard(take);
  };
  r.onerror = e => {
    if (take.rec !== r || isSilence(e, startedAt)) return;
    take.fails = (take.fails || 0) + 1;
    denied = ['audio-capture', 'not-allowed', 'aborted'].includes(e.error);
    // Mikrofon yang baru dilepas perekam kadang belum siap: coba lagi dulu
    const freeing = take.busy && !take.recording && denied && take.fails < SR_MAX_FAILURES;
    if (freeing) retry = true;
    else if (speechErrorText(e.error) || take.fails >= SR_MAX_FAILURES) { problem = speechFailText(e); reason = e; } else retry = true;
  };
  r.onend = () => {
    if (take.rec !== r || !takeOn(take)) return;
    take.rec = null;
    // Safari kadang berhenti tanpa hasil final: pakai teks terakhir yang tertangkap
    if (take.interim.trim()) { hearFinal(take, [take.interim]); take.interim = ''; if (afterHeard(take)) return; }
    if (problem && denied && take.recording) { nextMicWay(take, true); return; }
    if (problem) { reportProblem('Mikrofon gagal', reason, 'hafalan'); endTake(take, problem); return; }
    if (!heard && !retry) {
      take.quiet++;
      // Di HP lain pengenal suaranya tidak ditolak, tapi tidak dapat suara. Kalau tadi sempat ditolak
      // lalu hening juga saat berbagi, HP ini memang tidak bisa dua-duanya: ingat sampai aplikasi dibuka lagi.
      if (take.recording && take.cursor === take.first) { nextMicWay(take, take.busy); return; }
      if (take.quiet >= LEARN_QUIET) { finishTake(take); return; }
    }
    take.rounds = (take.rounds || 0) + 1; // kata pertama sesudah mikrofon menyala lagi bisa hilang
    learnTimer = setTimeout(() => { if (takeOn(take)) listenTake(take); }, retry && take.busy ? MIC_FREE_MS * 2 ** take.fails : _SR_RESTART_DELAY);
  };
  if (take.recording) setTimeout(() => {
    if (take.rec !== r || startedAt || !takeOn(take)) return;
    take.rec = null;
    try { r.abort(); } catch (e) {}
    nextMicWay(take, true);
  }, MIC_START_MS);
  try { r.start(); } catch (e) { take.rec = null; reportProblem('Mikrofon gagal', e, 'hafalan'); endTake(take, 'Mikrofon gagal dinyalakan. Ketuk lagi untuk mencoba.'); }
}
// true = sudah terbaca sampai akhir
function afterHeard(take) {
  if (take.cursor >= take.end) { finishTake(take); return true; }
  const tokens = spokenTokens(take.interim.split(/\s+/));
  if (tokens.length) take.shown = Math.max(take.shown, Math.min(take.end, judgeTake(take, tokens).end));
  take.shown = Math.max(take.shown, take.cursor);
  paintTake(take);
  return false;
}
// Selama membaca, cukup perbarui katanya. Menggambar ulang seluruh layar berat di HP kalau ayatnya banyak.
function paintTake(take) {
  learnRoot.querySelectorAll('[data-word]').forEach(el => {
    const i = +el.dataset.word, open = i < take.shown;
    el.className = !open ? (i === take.shown ? 'word-hidden word-next' : 'word-hidden') : i < take.cursor && take.marks[i] === 'wrong' ? 'word-bad' : '';
    if (open) el.removeAttribute('aria-hidden');
  });
  const hint = learnRoot.querySelector('.learn-hint span'), text = learnTexts()[1];
  if (hint.textContent !== text) hint.textContent = text;
  learnRoot.querySelector('.word-next')?.scrollIntoView({ block: 'nearest' });
}
// Posisi awal yang wajar: kata berikutnya, atau mengulang beberapa kata sebelumnya
function judgeTake(take, tokens) {
  const { cursor, first } = take, words = learn.words, starts = new Map([[cursor, 0]]);
  if (cursor === first) tokens = stripOpening(tokens, words.slice(first, first + 2));
  if (!tokens.length) return { score: 0, verdicts: [], end: cursor, tokens };
  for (let i = cursor - 1; i >= Math.max(first, cursor - 8); i--) starts.set(i, 0.3 + 0.03 * (cursor - i));
  const result = judgeReading(tokens, words, starts);
  // Mundur hanya untuk pengulangan yang benar
  const best = result.verdicts.some(v => v.verdict === 'wrong' && v.ref < cursor) ? judgeReading(tokens, words, new Map([[cursor, 0]])) : result;
  return { ...best, tokens };
}
// Pengenal suara memberi beberapa tebakan: ambil yang paling cocok dengan ayatnya
function hearFinal(take, guesses) {
  let best = null;
  guesses.map(text => spokenTokens(text.trim().split(/\s+/))).filter(tokens => tokens.length).forEach(tokens => {
    const result = judgeTake(take, tokens);
    if (!best || result.score > best.score + 0.01) best = result;
  });
  if (!best) return;
  fairVerdicts(best.verdicts, best.tokens, learn.words, take.rounds && _isMobile ? LEAD_AFTER_PAUSE : LEAD_FIRST).forEach(v => { if (v.ref < take.end) take.marks[v.ref] = v.verdict; });
  take.cursor = Math.max(take.cursor, Math.min(take.end, best.end));
  take.shown = take.cursor;
}
// Berhenti tanpa hasil, dengan alasannya
function endTake(take, note) {
  take.phase = 'done';
  stopTake(take);
  Object.assign(learn, { take: null, micNote: note });
  renderLearning();
  document.querySelector('#hafal-session .learn-main')?.focus({ preventScroll: true });
}
function finishTake(take) {
  clearTimeout(learnTimer);
  if (take.interim.trim()) { hearFinal(take, [take.interim]); take.interim = ''; }
  if (take.cursor === take.first) { reportProblem('Suara tidak terdengar', '', 'hafalan'); endTake(take, 'Belum ada bacaan yang terdengar. Ketuk mikrofon untuk coba lagi.'); return; }
  const total = take.end - take.first, count = m => take.marks.filter(x => x === m).length;
  const left = take.end - take.cursor;
  // Satu dua kata terakhir sering tidak tertangkap; lebih dari itu berarti belum selesai membaca
  const stopped = left > Math.max(1, total * 0.2), blurry = count('unsure') > Math.max(1, total * 0.25);
  const flagged = [];
  for (let i = take.first; i < take.cursor; i++) if (!take.marks[i] || take.marks[i] === 'wrong' || (blurry && take.marks[i] === 'unsure')) flagged.push(i);
  if (!stopped) for (let i = take.cursor; i < take.end; i++) flagged.push(i);
  const off = !stopped && count('ok') + count('unsure') < total / 2;
  Object.assign(take, { phase: 'done', flagged: new Set(flagged), result: stopped ? 'putus' : off ? 'jauh' : flagged.length ? 'cek' : 'lancar' });
  take.shown = stopped ? take.cursor : take.end;
  stopTake(take);
  if (!stopped && !off) { // selesai membaca, walau ada yang keliru
    for (let i = take.first; i < take.end; i++) learn.read.add(learn.words[i].ayahN);
    trackDailyActivity('hafalan');
  }
  if (take.result === 'lancar') playCorrectSound(); else playWrongSound();
  renderLearning();
  document.querySelector('#hafal-session .word-bad')?.scrollIntoView({ block: 'nearest' });
  document.querySelector('#hafal-session .result-sheet .btn-primary').focus({ preventScroll: true });
}
// Pindah aplikasi atau layar terkunci: jangan tetap merekam di belakang
document.addEventListener('visibilitychange', () => {
  const take = learn?.take;
  if (document.hidden && take?.phase === 'live') endTake(take, 'Mikrofon dimatikan karena kamu pindah aplikasi. Ketuk untuk baca lagi.');
});

// ── Simpan ──
async function isSilentAudio(blob) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  try {
    const samples = (await ctx.decodeAudioData(await blob.arrayBuffer())).getChannelData(0);
    for (const v of samples) if (Math.abs(v) >= MIC_SILENT_PEAK) return false;
    return true;
  } catch (e) { return false; } // tidak bisa diukur, jadi jangan dibuang
  finally { ctx.close().catch(() => {}); }
}
// Tanpa mikrofon (take kosong): hafalannya langsung dicatat, tanpa rekaman
async function saveLearned(withAudio = true) {
  const l = learn, take = l.take;
  if (l.saving) return;
  l.saving = true;
  if (take) renderLearning();
  const { surah, from, to } = l, range = from === to ? from : `${from}–${to}`, before = learnChecked(surah).length;
  let recorded = withAudio && take?.recording ? await take.recording : null, audioUrl = null;
  if (recorded && (!recorded.blob.size || await isSilentAudio(recorded.blob))) { recorded = null; reportProblem('Rekaman kosong', '', 'hafalan'); }
  if (recorded) {
    try { audioUrl = sbClient && currentUser ? await uploadSetoranAudio(`${currentUser.id}/hk_${surah}_${Date.now()}`, recorded.blob) : URL.createObjectURL(recorded.blob); }
    catch (e) {
      console.error('saveLearned:', e);
      reportProblem('Rekaman gagal tersimpan', e, 'hafalan');
      l.saving = false;
      l.saveFailed = true;
      if (learn === l) { renderLearning(); document.querySelector('#hafal-session .btn-primary').focus({ preventScroll: true }); }
      else showToast('Hafalanmu belum tersimpan. Buka lagi untuk mengulang.');
      return;
    }
  }
  const weak = take && [...new Set([...take.flagged].map(i => l.words[i].ayahN))];
  // Ayat yang belum terbaca juga perlu dilatih
  if (take?.result === 'putus') for (let i = take.cursor; i < take.end; i++) if (!weak.includes(l.words[i].ayahN)) weak.push(l.words[i].ayahN);
  addRecording(surah, { from, to, duration: recorded?.seconds || 0, audioUrl }, weak);
  rememberLearning(surah);
  trackDailyActivity('hafalan');
  const message = `${surahName(surah)} ayat ${range} masuk hafalanmu${!recorded ? ', tanpa rekaman' : currentUser ? '' : '. Masuk supaya rekamannya ikut tersimpan'}`;
  if (learn !== l) { showToast(message); return; }
  l.finished = true;
  setoranFinish({ surah, from, to, before, extra: !recorded ? (withAudio && take ? 'Tersimpan tanpa rekaman' : '') : currentUser ? '' : 'Masuk supaya rekamannya ikut tersimpan' }); // selesai.js
}
// Dari layar selesai: langsung ke ayat berikutnya di layar yang sama
function learnAgain(surah) {
  learn = newLearning(surah, learn.detail);
  loadLearning();
}
// ── Tampilan ──
const headButton = (data, label) => `<button class="soft-btn" ${data}>${label}</button>`;
function learnHead(note, button = '') {
  return `<div class="night-head"><button class="icon-btn" data-back aria-label="Kembali">${icon('back')}</button><b>${surahName(learn.surah)}${note ? `<small>${note}</small>` : ''}</b>${button}</div>`;
}
function learnStartHtml() {
  const { state, from, to, ayah, note, saved, resume, ayahs } = learn, direct = '<button class="btn-secondary" data-direct>Langsung Setor Hafalan</button>';
  if (state !== 'ready') return `${learnHead()}<div class="learn-list"><div class="learn-center">${state === 'load' ? '<p class="page-note" role="status">Memuat ayat…</p>'
    : '<h2>Ayatnya belum bisa dimuat</h2><p class="page-note">Cek internetmu, lalu coba lagi.</p><button class="btn-secondary" data-reload>Coba lagi</button>'}</div></div>`;
  const input = (side, label) => `<input type="number" inputmode="numeric" min="1" max="${ayahs.length}" value="${learn[side]}" data-range="${side}" aria-label="${label} ayat">`;
  return `${learnHead(`${ayahs.length} ayat`)}<div class="learn-list"><h2>Mau hafalin ayat berapa?</h2><p class="page-note">${note || 'Dengar dan ulangi dulu per ayat, lalu baca dari ingatan.'}</p>
      <div class="learn-range"><span>Ayat</span>${input('from', 'Dari')}<span>sampai</span>${input('to', 'Sampai')}<small>${to - from + 1} ayat</small></div>
      ${ayahs.slice(from - 1, to).map(a => `<div class="learn-preview"><i>${a.n}</i><p lang="ar" dir="rtl">${ayahText(a)}</p></div>`).join('')}</div>
    <div class="learn-foot"><button class="btn-primary" data-begin>${!saved ? 'Mulai menghafal' : resume === 'gabung' ? 'Lanjut murojaah ayat' : `Lanjut dari ayat ${ayah}`}</button><p class="learn-or">atau sudah hafal ayatnya?</p>${direct}</div>`;
}
function learnSteps() {
  const { step, ayah, from } = learn, names = [['dengar', 'Dengar'], ['baca', 'Baca'], ['cek', 'Cek hafalan'], ...(ayah > from ? [['gabung', 'Murojaah']] : [])];
  const now = names.findIndex(([key]) => key === step);
  return `<ol class="learn-steps">${names.map(([, label], i) => `<li class="${i < now ? 'done' : i === now ? 'now' : ''}"${i === now ? ' aria-current="step"' : ''}>${label}${i < now ? '<span class="sr-only"> selesai</span>' : ''}</li>`).join('')}</ol>`;
}
// Kata yang tertutup terbuka satu per satu saat terbaca
function learnRow(n) {
  const { step, ayah, take, peek, words } = learn, join = isJoined(learn), checking = step === 'cek' || join;
  const now = join || n === ayah, open = peek.has(n);
  let text = ayahText(learn.ayahs[n - 1]);
  if (checking && n <= ayah) {
    const start = words.findIndex(w => w.ayahN === n);
    if (!now) text = `<span class="word-hidden" aria-hidden="true">${text}</span>`;
    else text = learn.ayahs[n - 1].words.map((w, k) => {
      const i = start + k, bad = take && (take.flagged ? take.flagged.has(i) : i < take.cursor && take.marks[i] === 'wrong');
      const read = take && i < take.shown, next = take?.phase === 'live' && i === take.shown;
      const look = read ? (bad ? 'word-bad' : '') : open ? '' : next ? 'word-hidden word-next' : 'word-hidden';
      return `<span data-word="${i}" class="${look}"${look.startsWith('word-hidden') ? ' aria-hidden="true"' : ''}>${ayahText({ words: [w] })}</span>`;
    }).join(' ');
  }
  const kind = now ? 'now' : n < ayah ? 'done' : 'later', tag = join ? 'button' : 'div';
  return `<${tag} class="learn-row ${kind}"${join ? ` data-peek="${n}" aria-pressed="${open}" aria-label="Ayat ${n}, ${open ? 'tutup lagi' : 'lihat sebentar'}"${take ? ' disabled' : ''}` : ''}><i>${kind === 'done' ? icon('check', 16) : n}</i><p lang="ar" dir="rtl">${text}</p></${tag}>`;
}
// Cincin beruas: satu ruas penuh = satu kali
const learnRing = (n, total) => `<svg viewBox="0 0 100 100" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<circle cx="50" cy="50" r="46" pathLength="300" stroke-dasharray="${300 / total - 14} ${300 - 300 / total + 14}" stroke-dashoffset="${-(7 + i * 300 / total)}" class="${i < n ? 'on' : ''}"/>`).join('')}</svg>`;
function learnTexts() {
  const { step, ayah, times, audioError, take, micNote, peek } = learn;
  if (step === 'dengar') return [`Dengarkan ayat ${ayah}`, audioError ? 'Suaranya butuh internet. Ketuk Lewati untuk lanjut.' : `Diputar ${LEARN_TIMES.dengar} kali, ikuti sambil lihat ayatnya.`];
  if (step === 'baca') return [`Baca ayat ${ayah}`, times ? times < LEARN_TIMES.baca ? `${LEARN_TIMES.baca - times} kali lagi.` : 'Lanjut cek hafalan.' : 'Ketuk lingkaran tiap selesai baca 1 kali.'];
  const join = isJoined(learn), last = isLastCheck(learn);
  return [step === 'setor' ? `Setor ayat ${joinFrom(learn)}${joinFrom(learn) < ayah ? ` sampai ${ayah}` : ''}` : join ? `Murojaah ayat ${joinFrom(learn)} sampai ${ayah}` : `Baca ayat ${ayah} dari ingatan`,
    take?.phase === 'wait' ? 'Tunggu, menyiapkan mikrofon…' : take ? (take.cursor > take.first ? 'Mendengarkan bacaanmu…' : 'Silakan mulai membaca')
    : micNote || (step !== 'gabung' && peek.size ? 'Lihat sebentar, lalu tutup lagi.'
    : !learnMic ? (last ? 'Ketuk centang untuk simpan tanpa rekaman.' : 'Kalau sudah bisa, ketuk centang.')
    : last && micWay === MIC_SOLO ? 'Di HP ini hafalanmu tersimpan tanpa rekaman.'
    : last ? `Bacaanmu ikut direkam untuk riwayat setoran.${join ? ' Lupa? Ketuk ayatnya.' : ''}`
    : join ? 'Ketuk mikrofon. Lupa? Ketuk ayatnya.' : 'Ketuk mikrofon, lalu mulai baca.')];
}
function learnControls() {
  const { step, playing, times, take, peek, ayah } = learn;
  const side = (data, name, label, aria) => `<button class="soft-btn" ${data}${aria ? ` aria-label="${aria}"` : ''}>${icon(name, 18)}${label}</button>`;
  if (step === 'dengar') return `<span></span><button class="learn-main learn-ring" data-play aria-label="${playing ? 'Jeda' : 'Putar'}, sudah ${times} dari ${LEARN_TIMES.dengar} kali">${learnRing(times, LEARN_TIMES.dengar)}<i>${icon(playing ? 'pause' : 'play', 28)}</i></button>${side('data-go="baca"', 'skip', 'Lewati')}`;
  if (step === 'baca') return `${side('data-go="dengar"', 'sound', 'Dengar', 'Dengar lagi')}<button class="learn-main learn-ring" data-count aria-label="Sudah baca ${times} dari ${LEARN_TIMES.baca} kali. Ketuk untuk menambah">${learnRing(times, LEARN_TIMES.baca)}<i>${times}<small>/${LEARN_TIMES.baca}</small></i></button>${side('data-go="cek"', 'skip', 'Lewati')}`;
  if (take) return `<span></span><button class="learn-main gold-round live" data-stop aria-label="Selesai membaca">${icon('stop', 30)}</button><span></span>`;
  const left = step === 'setor' ? side(`data-peekall aria-pressed="${!!peek.size}"`, peek.size ? 'hide' : 'show', peek.size ? 'Tutup' : 'Intip') : step === 'gabung' ? side('data-go="dengar"', 'sound', 'Dengar', `Dengar lagi ayat ${ayah}`) : side(`data-peek="${ayah}" aria-pressed="${peek.has(ayah)}"`, peek.has(ayah) ? 'hide' : 'show', peek.has(ayah) ? 'Tutup' : 'Intip');
  return learnMic ? `${left}<button class="learn-main gold-round" data-mic aria-label="Mulai membaca">${icon('mic', 30)}</button>${side('data-mode', 'close', 'Tanpa Mic', 'Tanpa mikrofon')}`
    : `${left}<button class="learn-main gold-round" data-next aria-label="${isLastCheck(learn) ? 'Simpan ke Hafalanku' : 'Sudah bisa'}">${icon('check', 32)}</button>${side('data-mode', 'mic', 'Pakai Mic', 'Pakai mikrofon')}`;
}
function learnResult() {
  const { take, step, ayah, from, saving, saveFailed } = learn, last = isLastCheck(learn), n = take.flagged.size;
  const total = take.end - take.first, words = learn.words.slice(take.first, take.cursor).length;
  const sheet = (kind, mark, title, note, buttons) => `<div class="result-sheet ${kind}"><div class="result-head" role="status"><i>${icon(mark, 24)}</i><div><b>${title}</b>${note ? `<small>${note}</small>` : ''}</div></div><div class="learn-buttons">${buttons}</div></div>`;
  const button = (main, data, label) => `<button class="${main ? 'btn-primary' : 'btn-secondary'}" ${data}${saving ? ' disabled' : ''}>${label}</button>`;
  if (saveFailed && !saving) return sheet('near', 'alert', 'Rekamannya belum terkirim', 'Cek internetmu, lalu coba lagi.', button(true, 'data-next', 'Coba lagi') + button(false, 'data-plain', 'Simpan tanpa rekaman'));
  if (saving) return sheet(take.result === 'lancar' ? '' : 'near', take.result === 'lancar' ? 'check' : 'alert', 'Menyimpan hafalanmu…', '', button(true, 'data-next', 'Menyimpan…'));
  const again = main => button(main, 'data-mic', 'Coba lagi'), go = main => button(main, 'data-next', last ? 'Tetap simpan' : 'Lanjutkan');
  if (take.result === 'putus') return sheet('near', 'alert', 'Belum sampai akhir', `Baru terbaca ${words} dari ${total} kata.`, again(true) + go(false));
  if (take.result === 'jauh') return sheet('near', 'alert', 'Bacaannya belum pas', 'Banyak kata yang terdengar berbeda.', again(true) + go(false));
  if (take.result === 'cek') return sheet('near', 'alert', `${n === 1 ? 'Satu' : n} kata perlu dicek`, 'Yang ditandai terdengar berbeda.', go(true) + again(false));
  const next = last ? 'Simpan ke Hafalanku' : step === 'cek' && ayah > from ? `Murojaah ayat ${joinFrom(learn)} sampai ${ayah}` : `Lanjut ke ayat ${ayah + 1}`;
  return sheet('', 'check', 'Masyaa Allah, lancar', '', button(true, 'data-next', next));
}
// 'Ubah ayat' saat setor
function setorRangeHtml() {
  const row = (side, label) => `<div class="setor-range"><span>${label}</span><button data-less="${side}" aria-label="Kurangi ${label.toLowerCase()}">${icon('minus', 20)}</button><input type="number" inputmode="numeric" min="1" max="${learn.ayahs.length}" data-range="${side}" aria-label="${label}"><button data-more="${side}" aria-label="Tambah ${label.toLowerCase()}">${icon('plus', 20)}</button></div>`;
  return `<div class="result-sheet"><b class="setor-title">Setor ayat berapa?</b><p class="page-note">${surahName(learn.surah)} punya ${learn.ayahs.length} ayat.</p>${row('from', 'Dari ayat')}${row('to', 'Sampai ayat')}<button class="btn-primary" data-use></button></div>`;
}
// Tombolnya tidak dibuat ulang: ketukan yang sekaligus menutup keyboard harus tetap kena
function paintSetorRange(side) {
  const { from, to, ayahs } = learn, find = s => learnRoot.querySelector(s);
  find('.learn-list').innerHTML = learnRows(from, to);
  find('.learn-list').scrollTop = side === 'to' ? find('.learn-list').scrollHeight : 0;
  find('.night-head small').textContent = rangeText();
  ['from', 'to'].forEach(k => {
    find(`input[data-range=${k}]`).value = learn[k];
    [['less', 1], ['more', ayahs.length]].forEach(([d, edge]) => {
      const b = find(`[data-${d}=${k}]`), off = learn[k] === edge;
      if (off && b === document.activeElement) find(`input[data-range=${k}]`).focus({ preventScroll: true });
      b.disabled = off;
    });
  });
  find('[data-use]').textContent = `Pakai ${to - from + 1} ayat ini`;
}
const rangeText = () => learn.from === learn.to ? `Ayat ${learn.from}` : `Ayat ${learn.from} sampai ${learn.to}`;
const learnRows = (first, last) => Array.from({ length: last - first + 1 }, (_, i) => learnRow(first + i)).join('');
// moved = pindah langkah, jadi ayat yang sedang dihafal digulir ke atas
function renderLearning(moved) {
  if (learn.finished) return; // layar selesai sedang terbuka
  const root = learnRoot, { step, from, to, take, ayah, edit } = learn;
  const top = root.querySelector('.learn-list')?.scrollTop || 0;
  root.classList.toggle('light', step === 'pilih');
  if (step === 'pilih') { redraw(root, learnStartHtml()); if (!moved) root.querySelector('.learn-list').scrollTop = top; return; }
  const [first, last] = isJoined(learn) ? [joinFrom(learn), ayah] : [from, to], [title, hint] = learnTexts();
  const button = take || edit ? '' : step === 'setor' ? headButton('data-edit', 'Ubah ayat') : isLastCheck(learn) ? '' : headButton('data-direct', 'Langsung setor');
  redraw(root, `${learnHead(rangeText(), button)}${step === 'setor' ? '' : learnSteps()}
    <div class="learn-list">${learnRows(first, last)}</div>
    ${edit ? setorRangeHtml() : take?.phase === 'done' ? learnResult() : `<div class="learn-foot"><p class="learn-hint" role="status"><b>${title}</b><span>${hint}</span></p><div class="learn-controls">${learnControls()}</div></div>`}`);
  if (edit) { paintSetorRange('from'); return; }
  const list = root.querySelector('.learn-list'), now = list.querySelector('.learn-row.now');
  list.scrollTop = moved ? (isJoined(learn) ? 0 : now.offsetTop - list.offsetTop - 12) : top;
  if (take?.phase === 'live') list.querySelector('.word-next')?.scrollIntoView({ block: 'nearest' });
}

learnRoot.addEventListener('change', e => { if (e.target.dataset.range) setLearnRange(e.target.dataset.range, e.target.value); });
learnRoot.addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  const d = button.dataset;
  if ('back' in d) backLearn();
  else if ('reload' in d) loadLearning();
  else if ('begin' in d) goLearn(learn.resume);
  else if ('direct' in d) startSetor();
  else if ('edit' in d) editSetor();
  else if ('use' in d) { learn.edit = null; renderLearning(); learnRoot.querySelector('.learn-main').focus({ preventScroll: true }); }
  else if (d.less || d.more) setLearnRange(d.less || d.more, learn[d.less || d.more] + (d.more ? 1 : -1));
  else if (d.go) goLearn(d.go);
  else if ('play' in d) { if (learn.playing) { stopLearning(); renderLearning(); } else playLearnAyah(); }
  else if ('count' in d) countLearnRead();
  else if (d.peek) { if (!learn.peek.delete(+d.peek)) learn.peek.add(+d.peek); renderLearning(); }
  else if ('peekall' in d) { learn.peek = new Set(learn.peek.size ? [] : Array.from({ length: learn.to - learn.from + 1 }, (_, i) => learn.from + i)); renderLearning(); }
  else if ('mode' in d) { learnMic = !learnMic; learn.micNote = ''; renderLearning(); learnRoot.querySelector('.learn-main').focus({ preventScroll: true }); }
  else if ('mic' in d) { startTake(); learnRoot.querySelector('.learn-main')?.focus({ preventScroll: true }); }
  else if ('stop' in d) { if (learn.take.phase === 'wait') endTake(learn.take, ''); else finishTake(learn.take); }
  else if ('plain' in d) saveLearned(false);
  else if ('next' in d) nextLearn();
});
