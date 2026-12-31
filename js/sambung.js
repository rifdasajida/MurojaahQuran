// ════════════════════════════════════════════════════════════
//  HALAMAN SAMBUNG AYAT: pilih sumber soal, lalu jawab di layar malam
//  Penilaian jawabannya (judgeSambung) dan daftar juz ada di app.js.
// ════════════════════════════════════════════════════════════
// unpicked = surah hafalan yang tidak ikut, jadi hafalan baru otomatis ikut
// pinned = surah terpilih yang tampil paling atas (disusun ulang saat halaman dibuka atau dicari)
const sambungPick = { source: '', unpicked: new Set(), surahs: new Set(), ranges: {}, juz: new Set(), pinned: new Set(), query: '' };
// Soal butuh dua ayat berurutan yang sama-sama sudah dihafal
const sambungMine = () => getHafalankuData().filter(h => h.checkedAyahs.some(n => h.checkedAyahs.includes(n + 1)));
const pickedMine = () => sambungMine().filter(h => !sambungPick.unpicked.has(h.surahNum));
const sortedJuz = () => [...sambungPick.juz].sort((a, b) => a - b);

function sambungSummary() {
  const { source, surahs, ranges, juz } = sambungPick;
  if (source === 'mine') {
    const picked = pickedMine();
    if (!picked.length) return '';
    return `Soal dari ${picked.length === sambungMine().length ? 'semua' : `${picked.length} surah`} hafalanmu, ${picked.reduce((sum, h) => sum + h.checkedAyahs.length, 0)} ayat`;
  }
  if (source === 'surah') {
    if (surahs.size !== 1) return surahs.size ? `Soal dari ${surahs.size} surah pilihanmu` : '';
    const [n] = surahs;
    return `Soal dari ${surahName(n)}, ayat ${ranges[n].from} sampai ${ranges[n].to}`;
  }
  return !juz.size ? '' : juz.size < 6 ? `Soal dari juz ${sortedJuz().join(', ')}` : `Soal dari ${juz.size} juz pilihanmu`;
}

// ── Halaman pilih ──
const checkRow = (data, on, title, note) => `<button class="pick-row multi" ${data} aria-pressed="${on}"><span><b>${title}</b><small>${note}</small></span><i>${icon('check', 16)}</i></button>`;
function sambungSurahRows() {
  const { surahs, ranges, pinned, query } = sambungPick;
  const list = getAllSurahList().map(s => s.num).filter(n => matchesSearch(n, query)).sort((a, b) => pinned.has(b) - pinned.has(a) || a - b);
  const input = (n, side, label) => `<input type="number" inputmode="numeric" min="1" max="${surahLength(n)}" value="${ranges[n][side]}" data-range="${n}:${side}" aria-label="${surahName(n)} ${label} ayat">`;
  return list.map(n => checkRow(`data-surah="${n}"`, surahs.has(n), `${n}. ${surahName(n)}`, `${surahLength(n)} ayat`) +
    (surahs.has(n) ? `<div class="range-row"><span>Dari ayat</span>${input(n, 'from', 'dari')}sampai${input(n, 'to', 'sampai')}</div>` : '')).join('') || noResult('Surah tidak ditemukan.');
}
function sambungChoices() {
  const { source, unpicked, juz, query } = sambungPick;
  if (source === 'surah') return `${searchBox(query)}<div data-list>${sambungSurahRows()}</div>`;
  if (source === 'juz') return `<div class="number-grid">${Array.from({ length: 30 }, (_, i) => `<button data-juz="${i + 1}" aria-label="Juz ${i + 1}" aria-pressed="${juz.has(i + 1)}">${i + 1}</button>`).join('')}</div>`;
  const mine = sambungMine(), picked = pickedMine();
  return `<div class="select-all"><span>${picked.length} dari ${mine.length} surah dipilih</span><button class="text-btn" data-all>${picked.length === mine.length ? 'Kosongkan' : 'Pilih semua'}</button></div>${
    mine.map(h => checkRow(`data-mine="${h.surahNum}"`, !unpicked.has(h.surahNum), `${h.surahNum}. ${surahName(h.surahNum)}`, `${h.checkedAyahs.length} ayat dihafal`)).join('')}`;
}
function setSambungSource(source) { Object.assign(sambungPick, { source, query: '', pinned: new Set(sambungPick.surahs) }); }
// Dipanggil navTo setiap halaman ini dibuka
function showSambungPage() {
  const mine = sambungMine().length;
  const untouched = sambungPick.source === 'surah' && !sambungPick.surahs.size;
  if (!sambungPick.source || (sambungPick.source === 'mine' && !mine) || (untouched && mine)) setSambungSource(mine ? 'mine' : 'surah');
  else setSambungSource(sambungPick.source);
  renderSambungPage();
}
function renderSambungPage() {
  const { source } = sambungPick, summary = sambungSummary();
  const tabs = [...(sambungMine().length ? [['mine', 'Hafalanku']] : []), ['surah', 'Surah'], ['juz', 'Juz']];
  redraw(document.getElementById('sambung-root'), `<div class="page-night"><h2>Sambung Ayat</h2><p class="page-note">Perkuat hafalanmu dengan tes sambung ayat.</p>
      <div class="page-tabs" role="group" aria-label="Ambil soal dari">${tabs.map(([k, label]) => `<button data-source="${k}" aria-pressed="${source === k}">${label}</button>`).join('')}</div></div>
    <div class="page-sheet">${sambungChoices()}</div>
    <div class="dock"><p class="dock-note" role="status">${summary || `Pilih minimal 1 ${source === 'juz' ? 'juz' : 'surah'}`}</p><button class="btn-primary" data-start${summary ? '' : ' disabled'}>Mulai Sambung Ayat</button></div>`);
}
const sambungRoot = document.getElementById('sambung-root');
sambungRoot.addEventListener('input', e => {
  if (!e.target.matches('.search-box')) return;
  sambungPick.query = e.target.value;
  sambungPick.pinned = new Set(sambungPick.surahs);
  sambungRoot.querySelector('[data-list]').innerHTML = sambungSurahRows();
});
sambungRoot.addEventListener('change', e => {
  if (!e.target.dataset.range) return;
  const [n, side] = e.target.dataset.range.split(':'), range = sambungPick.ranges[n];
  range[side] = Math.min(surahLength(+n), Math.max(1, parseInt(e.target.value) || 1));
  if (range.from > range.to) range[side === 'from' ? 'to' : 'from'] = range[side];
  renderSambungPage();
});
sambungRoot.addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  const d = button.dataset, { unpicked, surahs, ranges, juz } = sambungPick;
  const toggle = (set, n) => { if (!set.delete(n)) set.add(n); };
  if ('start' in d) { openSambung(button); return; }
  if (d.source) setSambungSource(d.source);
  else if ('all' in d) { const clear = pickedMine().length === sambungMine().length; unpicked.clear(); if (clear) sambungMine().forEach(h => unpicked.add(h.surahNum)); }
  else if (d.mine) toggle(unpicked, +d.mine);
  else if (d.juz) toggle(juz, +d.juz);
  else if (d.surah) { toggle(surahs, +d.surah); ranges[d.surah] = { from: 1, to: surahLength(+d.surah) }; }
  renderSambungPage();
});

// ── Kumpulan soal ──
async function sambungPool() {
  const { source, surahs, ranges, juz } = sambungPick;
  const parts = source === 'mine' ? pickedMine().map(h => ({ surah: h.surahNum, from: 1, to: Infinity, known: new Set(h.checkedAyahs) }))
    : source === 'surah' ? [...surahs].map(n => ({ surah: n, ...ranges[n] }))
    : sortedJuz().flatMap(j => JUZ_MAP[j].surahs.map(r => ({ surah: r.s, from: r.from, to: r.to })));
  const loaded = await Promise.all(parts.map(p => loadDynamicSurah(p.surah)));
  const pool = parts.flatMap(({ surah, from, to, known }, i) => (loaded[i]?.ayahs || [])
    .filter((a, k, all) => k + 1 < all.length && a.n >= from && a.n < to && (!known || (known.has(a.n) && known.has(a.n + 1))))
    .map(a => ({ surah, ayah: a.n })));
  return { pool, failed: loaded.some(x => !x) };
}
function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ── Layar soal ──
// q.phase: 'listen' (ayat diputar) | 'ready' | 'record' | 'result'
let sambung = null;
let sambungRec = null;
let sambungResumeTimer = null;
const promptAudio = new Audio();

async function openSambung(button) {
  button.disabled = true;
  button.textContent = 'Memuat soal…';
  const { pool, failed } = await sambungPool();
  if (currentPage !== 'sambung' || sambung) return;
  renderSambungPage();
  if (!pool.length) { showToast(failed ? 'Soal belum bisa dimuat. Cek internetmu, lalu coba lagi.' : 'Pilih minimal 2 ayat yang berurutan.'); return; }
  sambung = { pool, deck: [], ok: 0, miss: 0, answered: 0, results: [], q: null };
  openNightScreen('sambung-quiz', closeSambung);
  nextQuestion();
  document.querySelector('#sambung-quiz [data-close]').focus({ preventScroll: true });
}
function closeSambung() {
  stopSambungRec();
  promptAudio.pause();
  if (sambung.answered) activityNote = `${sambung.answered} soal Sambung Ayat sudah dijawab`;
  sambung = null;
  showSambungPage();
  sambungRoot.querySelector('[data-start]').focus({ preventScroll: true });
}
// Satu putaran 10 soal, atau lebih cepat kalau ditutup. results = tiap soal yang dijawab, ok kalau ayatnya benar.
const SAMBUNG_ROUND = 10;
function endSambungRound() {
  stopSambungRec();
  promptAudio.pause();
  sambung.finished = true;
  sambungFinish(); // selesai.js
}
function newSambungRound() {
  Object.assign(sambung, { ok: 0, miss: 0, results: [], finished: false });
  nextQuestion();
  document.querySelector('#sambung-quiz [data-close]').focus({ preventScroll: true });
}
// Semua soal keluar sekali dulu sebelum ada yang berulang
function nextQuestion() {
  stopSambungRec();
  const s = sambung, last = s.q;
  if (!s.deck.length) {
    s.deck = shuffled(s.pool);
    const top = s.deck[s.deck.length - 1];
    if (last && s.deck.length > 1 && top.surah === last.surah && top.ayah === last.ayah) s.deck.reverse();
  }
  const { surah, ayah } = s.deck.pop(), ayahs = SURAHS[surah].ayahs, index = ayahs.findIndex(a => a.n === ayah);
  s.q = { surah, ayah, prompt: ayahs[index], target: ayahs[index + 1], targetIdx: index + 1, spoken: [], heard: '', hint: false, result: null };
  playPrompt();
}
function playPrompt() {
  stopSambungRec();
  const q = sambung.q;
  Object.assign(q, { phase: 'listen', spoken: [], heard: '' });
  promptAudio.src = getAudioUrl(q.surah, q.ayah);
  promptAudio.play().catch(e => { if (e.name === 'NotAllowedError') promptEnded(); });
  setSambungStatus('Dengarkan ayatnya dulu');
}
function promptEnded(message = 'Tekan mikrofon, lalu baca ayat berikutnya') {
  if (sambung?.q.phase !== 'listen' || sambung.finished) return;
  sambung.q.phase = 'ready';
  setSambungStatus(message);
}
promptAudio.addEventListener('ended', () => promptEnded());
promptAudio.addEventListener('error', () => promptEnded('Suaranya belum bisa dimuat. Kamu tetap bisa menjawab dari teksnya.'));

function setSambungStatus(text) { sambung.q.status = text; renderSambungQuiz(); }

function renderSambungQuiz() {
  if (sambung.finished) return; // layar selesai sedang terbuka
  const { q, ok, miss } = sambung, { phase, result } = q, done = phase === 'result', live = phase === 'record';
  const text = (words, cls) => `<div class="ayah-text${cls}" lang="ar" dir="rtl">${words}</div>`;
  const next = live && q.heard ? text(escapeHtml(q.heard), ayahSize(q.target))
    : q.hint ? text(ayahText({ words: q.target.words.slice(0, 2) }) + ' …', '') : '<p class="ayah-label">Apa lanjutannya?</p>';
  redraw(document.getElementById('sambung-quiz'), `<div class="night-head"><button class="icon-btn" data-close aria-label="Selesai dan kembali memilih">${icon('close')}</button><b>${surahName(q.surah)}, ayat ${q.ayah}</b>
      <span class="score"><span class="ok">${icon('check', 14)}${ok}<small>benar</small></span><span class="miss">${icon('close', 13)}${miss}<small>salah</small></span></span></div>
    <div class="night-body"><div>${text(ayahText(q.prompt), ' big' + ayahSize(q.prompt))}
      <button class="soft-btn replay" data-replay${phase === 'listen' || live ? ' disabled' : ''}>${icon('sound', 18)}${phase === 'listen' ? 'Sedang diputar' : 'Dengar lagi'}</button>${done ? '' : `<div class="next-ayah">${next}</div>`}</div></div>
    ${done ? sambungResultSheet(q, result) : `<div class="night-foot"><p class="night-status" role="status">${q.status}</p>
      <div class="talk-row"><button class="soft-btn" data-hint aria-pressed="${q.hint}">${icon('hint', 18)}Petunjuk</button>
        <button class="gold-round${live ? ' live' : ''}" data-mic aria-pressed="${live}" aria-label="${live ? 'Selesai membaca' : 'Mulai membaca'}"${phase === 'listen' ? ' disabled' : ''}>${icon(live ? 'stop' : 'mic', 30)}</button>
        <button class="soft-btn" data-next>${icon('skip', 18)}Lewati</button></div></div>`}`);
}
function sambungResultSheet(q, { outcome, marks, read, total }) {
  const last = sambung.results.length >= SAMBUNG_ROUND;
  const flagged = marks.filter(m => m !== 'ok').length, heard = marks.filter(m => m !== 'missing').length;
  // Ayatnya sudah benar tapi belum lengkap atau banyak keliru: tandai per kata. Kalau ayatnya lain, tampilkan jawabannya saja.
  const marked = outcome !== 'belum' || (read > 0 && marks.filter(m => m === 'ok').length >= read / 2);
  const [mark, title, note] = {
    benar: ['check', 'Masyaa Allah, benar!', flagged ? 'Kata kuning kurang jelas terdengar, cek lagi ya.' : last ? '' : 'Lanjut ke soal berikutnya.'],
    hampir: ['alert', 'Hampir benar', `${flagged} kata perlu dicek. Tidak dihitung salah.`],
    belum: ['close', 'Belum tepat', !marked ? 'Ini lanjutan yang benar.' : heard < total ? `Baru terbaca ${heard} dari ${total} kata.` : `${flagged} kata perlu dicek.`],
  }[outcome];
  const words = q.target.words.map((w, i) => `<span class="answer-word ${marked ? marks[i] : ''}">${ayahText({ words: [w] })}</span>`).join(' ');
  const again = main => `<button class="${main ? 'btn-primary' : 'btn-secondary'}" data-again>Coba lagi</button>`;
  const next = (main, label) => `<button class="${main ? 'btn-primary' : 'btn-secondary'}" data-next>${label}</button>`;
  return `<div class="result-sheet ${{ hampir: 'near', belum: 'miss' }[outcome] || ''}"><div class="result-head" role="status"><i>${icon(mark, 24)}</i><div><b>${title}</b><small>${note}</small></div></div>
    <div class="ayah-text answer${ayahSize(q.target)}" lang="ar" dir="rtl">${words}</div>
    ${!marked ? `<p class="heard">Terdengar: <span lang="ar" dir="rtl">${escapeHtml(q.heard)}</span></p>` : ''}
    <div class="button-row${outcome === 'benar' ? ' single' : ' wide-right'}">${outcome === 'benar' ? next(true, last ? 'Lihat hasil' : 'Soal berikutnya') : outcome === 'hampir' ? again(false) + next(true, last ? 'Lihat hasil' : 'Soal berikutnya') : next(false, last ? 'Lihat hasil' : 'Lewati') + again(true)}</div></div>`;
}
document.getElementById('sambung-quiz').addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  const d = button.dataset, q = sambung.q;
  if ('close' in d) { if (sambung.results.length) endSambungRound(); else closeLayer(); }
  else if ('replay' in d) playPrompt();
  else if ('hint' in d) { q.hint = !q.hint; renderSambungQuiz(); }
  else if ('next' in d) { if (sambung.results.length >= SAMBUNG_ROUND) endSambungRound(); else nextQuestion(); }
  else if ('again' in d) { Object.assign(q, { phase: 'ready', result: null, heard: '' }); setSambungStatus('Tekan mikrofon untuk coba lagi'); document.querySelector('#sambung-quiz [data-mic]').focus({ preventScroll: true }); }
  else if ('mic' in d) { if (q.phase === 'record') finishAnswer(); else { q.spoken = []; q.heard = ''; startSambungRec(); } }
});

// ── Mendengarkan jawaban ──
// q.spoken = kata yang sudah tertangkap untuk soal ini, termasuk sebelum jeda napas
function startSambungRec() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const q = sambung.q;
  if (!SR) { setSambungStatus('Browser ini belum mendukung pengenalan suara. Coba pakai Chrome atau Safari.'); return; }
  stopSambungRec();
  const r = sambungRec = new SR();
  const before = q.heard;
  let final = '', interim = '', problem = '', startedAt;
  r.lang = 'ar-SA';
  r.continuous = false; // hasil ganda di Chrome HP kalau terus-menerus
  r.interimResults = true;
  r.maxAlternatives = 3;
  r.onresult = e => {
    if (sambungRec !== r || final) return;
    interim = '';
    let sure = '';
    for (const res of e.results) { if (res.isFinal) sure += pickSambungAlternative(res) + ' '; else interim += res[0].transcript; }
    final = sure.trim();
    q.heard = `${before} ${final || interim}`.trim();
    r.heard = final || interim;
    renderSambungQuiz();
    if (final) setTimeout(() => { if (sambungRec === r) judgeAnswer(final, false); }, 20);
  };
  r.onstart = () => { startedAt = Date.now(); };
  r.onerror = e => {
    if (sambungRec !== r || isSilence(e, startedAt)) return;
    problem = speechFailText(e);
    reportProblem('Mikrofon gagal', e, 'sambung ayat');
  };
  r.onend = () => {
    if (sambungRec !== r || final) return; // sudah dihentikan, diganti, atau sedang dinilai
    sambungRec = null;
    // Safari kadang berhenti tanpa hasil final: pakai teks terakhir yang tertangkap
    if (!problem && interim.trim()) judgeAnswer(interim, false);
    else if (!problem && q.spoken.length) judgeAnswer('', true); // sudah baca sebagian lalu diam
    else { q.phase = 'ready'; setSambungStatus(problem || 'Tidak terdengar. Tekan mikrofon untuk coba lagi'); }
  };
  try { r.start(); }
  catch (e) { sambungRec = null; q.phase = 'ready'; reportProblem('Mikrofon gagal', e, 'sambung ayat'); setSambungStatus('Mikrofon gagal dinyalakan. Tekan lagi untuk mencoba'); return; }
  q.phase = 'record';
  if (!q.spoken.length) q.status = 'Mendengarkan bacaanmu…';
  renderSambungQuiz();
}
function stopSambungRec() {
  clearTimeout(sambungResumeTimer);
  const r = sambungRec;
  sambungRec = null;
  if (r) try { r.abort(); } catch (e) {}
}
// Ketuk tombol berhenti: nilai yang sudah tertangkap
function finishAnswer() { judgeAnswer(sambungRec?.heard || '', true); }

// finished = sudah selesai membaca (ketuk mikrofon atau diam), bukan sekadar jeda napas
function judgeAnswer(text, finished) {
  stopSambungRec();
  const q = sambung.q;
  q.spoken.push(...spokenTokens(text.split(/\s+/)));
  if (!q.spoken.length) { q.phase = 'ready'; setSambungStatus('Tidak terdengar. Tekan mikrofon untuk coba lagi'); return; }
  const result = judgeSambung(sambungRefWords(SURAHS[q.surah]), q.targetIdx, q.spoken, finished);
  if (result.outcome === 'lanjut') {
    setSambungStatus(result.read ? `Bagus, lanjutkan (${result.read} dari ${result.total} kata)` : 'Itu ayat soalnya. Baca lanjutannya');
    sambungResumeTimer = setTimeout(startSambungRec, _SR_RESTART_DELAY);
    return;
  }
  q.phase = 'result';
  q.result = result;
  if (!q.answered) { q.answered = true; sambung.answered++; sambung.results.push({ surah: q.surah }); } // coba lagi tetap satu soal
  sambung.results.at(-1).ok = result.outcome !== 'belum';
  if (result.outcome === 'benar') { sambung.ok++; playCorrectSound(); } else playWrongSound();
  if (result.outcome === 'belum') sambung.miss++;
  trackDailyActivity('sambung');
  renderSambungQuiz();
  document.querySelector('#sambung-quiz .btn-primary').focus({ preventScroll: true });
}
// Pengenal suara memberi beberapa tebakan: ambil yang paling cocok dengan ayatnya
function pickSambungAlternative(res) {
  const alts = [...res].map(a => a.transcript.trim()).filter(Boolean);
  if (alts.length < 2) return alts[0] || '';
  const { q } = sambung, words = sambungRefWords(SURAHS[q.surah]);
  let best = alts[0], bestScore = -Infinity;
  for (const alt of alts) {
    const { score } = judgeSambung(words, q.targetIdx, q.spoken.concat(spokenTokens(alt.split(/\s+/))), false);
    if (score > bestScore + 0.01) { bestScore = score; best = alt; }
  }
  return best;
}
