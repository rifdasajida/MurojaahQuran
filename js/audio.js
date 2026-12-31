// ════════════════════════════════════════════════════════════
//  HALAMAN ULANG AUDIO: atur surah dan ayat, lalu putar berulang di layar malam
// ════════════════════════════════════════════════════════════
const AUDIO_QUICK_REPEATS = [1, 3, 5, 10, 20];
const AUDIO_LAST_KEY = 'murajaah_last_play'; // { surah, from, to, repeat }, disimpan saat diputar
const audioSet = { surah: 1, from: 1, to: 5, repeat: 3 };
let audioTouched = false; // sudah diatur atau diputar sejak halaman dimuat, jadi pilihannya jangan diganti
let audioPlay = null; // saat pemutar terbuka: { ayah, round, state: 'playing' | 'paused' | 'done' | 'error' }
// Satu pemutar dipakai terus: di iPhone, pemutar baru tidak boleh bunyi tanpa ketukan
const audioEl = new Audio();

function getAudioUrl(s, a) { return `https://everyayah.com/data/Alafasy_128kbps/${String(s).padStart(3, '0')}${String(a).padStart(3, '0')}.mp3`; }
const audioRangeText = () => audioSet.from === audioSet.to ? `ayat ${audioSet.from}` : `ayat ${audioSet.from} sampai ${audioSet.to}`;

// ── Pilihan awal: terakhir diputar, lalu hafalan yang sedang berjalan, lalu Al-Fatihah ──
function lastPlayed() {
  try {
    const p = JSON.parse(localStorage.getItem(AUDIO_LAST_KEY));
    return p && p.from >= 1 && p.from <= p.to && p.to <= surahLength(p.surah) ? p : null;
  } catch (e) { return null; }
}
function learningAudio() {
  const latest = h => h.recordings.at(-1)?.date || h.addedAt;
  const data = getHafalankuData().sort((a, b) => latest(b).localeCompare(latest(a)));
  const learning = data.filter(h => !isComplete(h)), last = +localStorage.getItem('murajaah_hafal_terakhir');
  const entry = learning.find(h => h.surahNum === last) || learning[0] || data[0];
  if (!entry) return null;
  const surah = entry.surahNum, saved = learnProgress(surah), from = saved?.from || firstUnlearned(surah); // hafal.js
  return { surah, from, to: saved?.to || Math.min(from + 4, surahLength(surah)) };
}
// Dipanggil navTo setiap halaman ini dibuka
function showAudioPage() {
  if (!audioTouched) Object.assign(audioSet, { surah: 1, from: 1, to: 5 }, lastPlayed() || learningAudio());
  renderAudioPage();
}

// ── Halaman pengaturan ──
function renderAudioPage() {
  const { surah, from, to, repeat } = audioSet, total = surahLength(surah);
  const ayahInput = (field, value, label) => `<input type="number" inputmode="numeric" min="1" max="${total}" value="${value}" data-field="${field}" aria-label="${label}">`;
  redraw(document.getElementById('audio-root'), `<div class="page-night"><h2>Ulang Audio</h2><p class="page-note">Putar ayat yang sedang kamu hafalkan berulang kali.</p></div>
    <div class="page-sheet"><div class="soft-card audio-form">
      <button data-pick-surah aria-label="Surah ${surahName(surah)}. Ganti"><span>Surah</span><b>${surah}. ${surahName(surah)}</b>${icon('next', 18)}</button>
      <div><span>Ayat<small>Total ${total}</small></span>${ayahInput('from', from, 'Dari ayat')}<em>sampai</em>${ayahInput('to', to, 'Sampai ayat')}</div>
      <div class="repeat-row"><span>Diulang</span><div class="stepper"><button data-step="-1" aria-label="Kurangi pengulangan"${repeat < 2 ? ' disabled' : ''}>${icon('minus', 20)}</button>
          <label><input type="number" inputmode="numeric" min="1" max="99" value="${repeat}" data-field="repeat" aria-label="Jumlah pengulangan" style="width:calc(${String(repeat).length}ch + 6px)"> kali</label>
          <button data-step="1" aria-label="Tambah pengulangan"${repeat > 98 ? ' disabled' : ''}>${icon('plus', 20)}</button></div>
        <div class="quick-picks" role="group" aria-label="Pilihan cepat">${AUDIO_QUICK_REPEATS.map(n => `<button data-repeat="${n}" aria-pressed="${n === repeat}">${n}x</button>`).join('')}</div></div>
    </div></div>
    <div class="dock"><button class="btn-primary" data-start>${icon('play', 18)}Putar</button></div>`);
}

function setAudioField(field, raw) {
  audioTouched = true;
  const max = field === 'repeat' ? 99 : surahLength(audioSet.surah);
  audioSet[field] = Math.min(max, Math.max(1, parseInt(raw) || 1));
  if (field === 'from' && audioSet.to < audioSet.from) audioSet.to = audioSet.from;
  if (field === 'to' && audioSet.from > audioSet.to) audioSet.from = audioSet.to;
  renderAudioPage();
}
function setAudioSurah(n) {
  audioTouched = true;
  audioSet.surah = n;
  if (audioSet.from > surahLength(n)) audioSet.from = 1;
  audioSet.to = Math.min(audioSet.to, surahLength(n));
  renderAudioPage();
}
const audioRoot = document.getElementById('audio-root');
audioRoot.addEventListener('change', e => { if (e.target.dataset.field) setAudioField(e.target.dataset.field, e.target.value); });
audioRoot.addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  const d = button.dataset;
  if ('start' in d) openAudioPlayer();
  else if ('pickSurah' in d) openSurahSheet(audioSet.surah, setAudioSurah);
  else if (d.step) setAudioField('repeat', audioSet.repeat + +d.step);
  else if (d.repeat) setAudioField('repeat', d.repeat);
});

// ── Pemutar ──
// Rentang ayat diputar utuh sampai akhir, lalu diulang dari awal
function openAudioPlayer() {
  audioTouched = true;
  localStorage.setItem(AUDIO_LAST_KEY, JSON.stringify(audioSet));
  openNightScreen('audio-player', () => {
    audioEl.pause();
    audioPlay = null;
    renderAudioPage();
    document.querySelector('#audio-root [data-start]')?.focus({ preventScroll: true });
  });
  restartAudio();
  document.querySelector('#audio-player [data-toggle]')?.focus({ preventScroll: true });
  // Suaranya tidak perlu menunggu teks ayatnya
  if (!SURAHS[audioSet.surah]) loadDynamicSurah(audioSet.surah).then(() => { if (audioPlay) renderAudioPlayer(); });
}
function restartAudio() { audioPlay = { ayah: audioSet.from, round: 1 }; playAudioAyah(); }
function playAudioAyah() {
  audioPlay.state = 'playing';
  audioEl.src = getAudioUrl(audioSet.surah, audioPlay.ayah);
  audioEl.play().catch(e => { if (e.name === 'NotAllowedError' && audioPlay) { audioPlay.state = 'paused'; renderAudioPlayer(); } });
  renderAudioPlayer();
}
function moveAudioAyah(step) {
  const { from, to, repeat } = audioSet, p = audioPlay;
  let ayah = p.ayah + step, round = p.round;
  if (ayah > to) { ayah = from; round++; } else if (ayah < from) { ayah = to; round--; }
  if (round < 1 || round > repeat) return false;
  Object.assign(p, { ayah, round });
  if (p.state === 'paused') { audioEl.src = getAudioUrl(audioSet.surah, ayah); renderAudioPlayer(); } else playAudioAyah();
  return true;
}
function toggleAudio() {
  if (audioPlay.state === 'playing') { audioPlay.state = 'paused'; audioEl.pause(); renderAudioPlayer(); }
  else if (audioPlay.state === 'error') playAudioAyah();
  else { audioPlay.state = 'playing'; audioEl.play().catch(() => {}); renderAudioPlayer(); }
}
audioEl.addEventListener('ended', () => {
  if (!audioPlay || moveAudioAyah(1)) return;
  audioPlay.state = 'done';
  renderAudioPlayer();
  document.querySelector('#audio-player .btn-primary').focus({ preventScroll: true });
});
// Tidak ada internet: berhenti di ayat ini, jangan melompat diam-diam ke ayat berikutnya
audioEl.addEventListener('error', () => { if (audioPlay) { reportProblem('Audio gagal dimuat', audioEl.error, 'ulang audio'); audioPlay.state = 'error'; renderAudioPlayer(); } });
// Dijeda dari luar, misalnya telepon masuk atau tombol di earphone
audioEl.addEventListener('pause', () => { if (audioPlay?.state === 'playing' && !audioEl.ended && audioEl.currentTime > 0) { audioPlay.state = 'paused'; renderAudioPlayer(); } });
audioEl.addEventListener('play', () => { if (audioPlay?.state === 'paused') { audioPlay.state = 'playing'; renderAudioPlayer(); } });

function renderAudioPlayer() {
  const { surah, from, to, repeat } = audioSet, { ayah, round, state } = audioPlay;
  const count = to - from + 1, step = ayah - from, playing = state === 'playing';
  const text = SURAHS[surah]?.ayahs?.[ayah - 1];
  const progress = count <= 12
    ? Array.from({ length: count }, (_, i) => `<i class="${i < step ? 'done' : i === step ? 'now' : ''}"></i>`).join('')
    : `<u style="width:${step / count * 100}%"></u>`;
  redraw(document.getElementById('audio-player'), `<div class="night-head"><button class="icon-btn" data-close aria-label="Berhenti dan kembali">${icon('close')}</button><b>${surahName(surah)}, ${audioRangeText()}</b></div>
    <div class="night-body"><div>${text ? `<div class="ayah-text big${ayahSize(text)}" lang="ar" dir="rtl">${ayahText(text)}</div>` : ''}<p class="ayah-label">Ayat ${ayah}</p></div></div>
    ${state === 'done' ? `<div class="result-sheet"><div class="result-head" role="status"><i>${icon('check', 24)}</i><div><b>Selesai</b><small>${surahName(surah)} ${audioRangeText()}, sudah diputar ${repeat} kali.</small></div></div>
        <div class="button-row"><button class="btn-secondary" data-close>Atur lagi</button><button class="btn-primary" data-restart>Putar lagi</button></div></div>`
      : `<div class="night-foot"><p class="night-status" role="status">${state === 'error' ? 'Audio belum bisa dimuat. Cek internetmu, lalu coba lagi.' : `${playing ? 'Ulangan' : 'Dijeda, ulangan'} ke-${round} dari ${repeat}`}</p>
        <div class="play-progress" aria-hidden="true">${progress}</div>
        <div class="player-controls"><button class="round-btn" data-move="-1" aria-label="Ayat sebelumnya"${step === 0 && round === 1 ? ' disabled' : ''}>${icon('previous', 24)}</button>
          <button class="gold-round" data-toggle aria-label="${state === 'error' ? 'Coba lagi' : playing ? 'Jeda' : 'Lanjut'}">${icon(state === 'error' ? 'restart' : playing ? 'pause' : 'play', 32)}</button>
          <button class="round-btn" data-move="1" aria-label="Ayat berikutnya"${ayah === to && round === repeat ? ' disabled' : ''}>${icon('following', 24)}</button></div></div>`}`);
}
document.getElementById('audio-player').addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  const d = button.dataset;
  if ('close' in d) closeLayer();
  else if ('toggle' in d) toggleAudio();
  else if ('restart' in d) { restartAudio(); document.querySelector('#audio-player [data-toggle]').focus({ preventScroll: true }); }
  else if (d.move) moveAudioAyah(+d.move);
});
renderAudioPage();
