// ════════════════════════════════════════════════════════════
//  MINTA DISIMAK: kirim satu rekaman ke satu teman selingkaran, teman menandai kata yang keliru
//  Server: supabase/minta-disimak.sql. Kalau belum terpasang, _reviews tetap null dan fiturnya tidak muncul.
//  Yang meminta: tombol di layar selesai dan Hafalanku, kartu Beranda, layar hasil.
//  Yang menyimak: kartu Beranda, daftar di tab Teman, layar simak.
// ════════════════════════════════════════════════════════════
ICONS.ear = '<path d="M7 9a5.500 5.500 0 0 1 11 0c0 4-4 4.500-4 8a3 3 0 0 1-5.500 1.500M10 9.500a2.500 2.500 0 0 1 5 0c0 1.500-1.500 2-1.500 3"/>';
ICONS.lock = '<rect x="5" y="11" width="14" height="9" rx="2.500"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>';

const MISTAKES = ['Salah baca', 'Ada yang terlewat', 'Panjang pendeknya'];
const VOICE_MAX = 30;       // detik, catatan suara penyimak
const MARK_LEAD = 3;        // detik sebelum katanya: biasanya diketuk sesaat setelah terdengar
const REVIEW_LATE = 2;      // hari tanpa balasan sebelum ditawari teman lain
const REVIEW_WAIT = 'murajaah_simak_tunggu'; // { id: tanggal "Tunggu dulu" }

let _reviews = null;        // { mine, asked, trash }; null = belum dimuat atau fungsi servernya belum terpasang
let _reviewRequest = 0;
const reviewDrafts = new Map(); // catatan yang belum dikirim, kalau layarnya ditutup di tengah jalan

const reviewRange = r => `${surahName(r.surah)} ayat ${r.from === r.to ? r.from : `${r.from}–${r.to}`}`;
const reviewDay = r => localDateStr(new Date(r.sent_at));
const avatar = (name, extra = '') => `<span class="circle-avatar on${extra}" aria-hidden="true">${escapeHtml([...name][0].toUpperCase())}</span>`;
const reviewFriends = () => (_circle?.members || []).filter(m => !m.me);
const canAskReview = () => !!(currentUser && _reviews && reviewFriends().length);
const recordingReview = url => _reviews?.mine.find(r => r.path === ownAudioPath(url));

// ── Server ──
async function loadReviews() {
  const request = ++_reviewRequest;
  try {
    const data = await callCircle('review_state');
    if (request !== _reviewRequest || !currentUser) return;
    setReviews(data);
    if (data.trash.length) clearReviewTrash(data.trash);
  } catch (e) {
    if (e.code !== 'PGRST202') console.warn('Simakan gagal dimuat:', e);
  }
}
function setReviews(data) {
  const changed = JSON.stringify(data) !== JSON.stringify(_reviews);
  _reviews = data;
  if (changed) drawReviews();
}
// Untuk aksi yang membalas keadaan terbaru. Return true kalau berhasil.
async function changeReview(name, args) {
  _reviewRequest++;
  try {
    setReviews(await callCircle(name, args));
    return true;
  } catch (e) {
    console.warn(name + ' gagal:', e);
    showToast(e.message === 'TOO_MANY' ? 'Masih ada 10 rekaman yang menunggu disimak. Tunggu dulu, ya'
      : e.message === 'NOT_ALLOWED' ? 'Temanmu sudah tidak di lingkaran ini, atau rekamannya sudah terhapus'
      : 'Belum berhasil. Cek koneksi, lalu coba lagi', 3500);
    if (e.message === 'NOT_ALLOWED') loadCircle();
    return false;
  }
}
// Notifikasi cuma tambahan: kalau gagal, temannya tetap melihat saat membuka aplikasi
function pushReview(id, event) {
  callSender({ action: 'simak', id, event }).catch(e => console.warn('Kabar simakan gagal dikirim:', e));
}
// Suara penyimak dari permintaan yang sudah dihapus pemiliknya
async function clearReviewTrash(paths) {
  try {
    const { error } = await sbClient.storage.from(AUDIO_BUCKET).remove(paths);
    if (error) throw error;
    await callCircle('review_clean');
  } catch (e) { console.warn('Suara lama belum terhapus:', e); }
}
// Dipanggil deleteAudioFiles: rekaman yang dihapus tidak bisa disimak lagi
function forgetReviews(paths) {
  const known = _reviews?.mine.filter(r => paths.includes(r.path)).map(r => r.path) || [];
  if (known.length) changeReview('review_cancel', { p_paths: known });
}
async function downloadReviewAudio(path) {
  const { data, error } = await sbClient.storage.from(AUDIO_BUCKET).download(path);
  if (error) throw error;
  return withRealAudioType(data);
}

// ── Tampilan di halaman yang sudah ada ──
function drawReviews() {
  renderReviewCards();
  if (_circleTab && document.getElementById('streak-detail').classList.contains('open')) renderCircleTab();
  // Jangan memotong rekaman yang sedang diputar
  if (hkDetailSurah && ![...document.querySelectorAll('#hafalanku-root audio')].some(a => !a.paused)) renderHafalankuList();
}
const waitingUntil = () => { try { return JSON.parse(localStorage.getItem(REVIEW_WAIT)) || {}; } catch (e) { return {}; } };
const isLate = r => r.status === 'waiting' && daysSince(waitingUntil()[r.id] || reviewDay(r)) >= REVIEW_LATE;
const reviewCard = (name, title, note, buttons) => `<section class="circle-card review-card"><div class="review-who">${avatar(name)}<span><b>${title}</b><small>${note}</small></span></div>
  <div class="review-buttons">${buttons.map(([action, id, label], i) => `<button class="${i === buttons.length - 1 ? 'btn-primary' : 'btn-secondary'}" data-${action}="${id}">${label}</button>`).join('')}</div></section>`;

function renderReviewCards() {
  const { mine = [], asked = [] } = _reviews || {}, cards = [];
  const ask = asked.find(r => r.status === 'waiting'), thanks = asked.find(r => r.thanks === 'sent');
  // Satu kartu untuk tiap keperluan; sisanya menyusul setelah yang ini selesai, atau terlihat di tab Teman
  if (ask) cards.push(reviewCard(ask.name, `${escapeHtml(ask.name)} minta disimak`, `${reviewRange(ask)}, ${durationText(ask.seconds)}`, [['decline', ask.id, 'Belum bisa'], ['simak', ask.id, 'Simak']]));
  const done = mine.find(r => r.status === 'done' && !r.seen), declined = mine.find(r => r.status === 'declined'), late = mine.find(isLate);
  if (done) cards.push(reviewCard(done.name, `${escapeHtml(done.name)} sudah menyimak`, `${reviewRange(done)}, ${done.notes.length ? `ada ${done.notes.length} catatan` : 'sudah lancar'}`, [['result', done.id, 'Lihat hasil']]));
  else if (declined) cards.push(reviewCard(declined.name, `${escapeHtml(declined.name)} belum bisa menyimak`, reviewRange(declined), [['cancel', declined.id, 'Nanti saja'], ['other', declined.id, 'Pilih teman lain']]));
  else if (late) cards.push(reviewCard(late.name, `${escapeHtml(late.name)} belum sempat menyimak`, `${reviewRange(late)}, dikirim ${relativeDay(reviewDay(late))}`, [['wait', late.id, 'Tunggu dulu'], ['other', late.id, 'Pilih teman lain']]));
  if (thanks) cards.push(reviewCard(thanks.name, `${escapeHtml(thanks.name)} bilang makasih`, `Kamu sudah menyimak ${reviewRange(thanks)}`, [['thanked', thanks.id, 'Sama-sama']]));
  redraw(document.getElementById('review-cards'), cards.join(''));
}
// Bagian di tab Teman
function reviewList() {
  const list = (_reviews?.asked || []).filter(r => r.status === 'waiting');
  return list.length ? `<section class="review-list"><h3>Perlu disimak</h3>${list.map(r =>
    `<div class="review-who">${avatar(r.name)}<span><b>${escapeHtml(r.name)}</b><small>${reviewRange(r)}, ${durationText(r.seconds)}</small></span><button class="btn-primary" data-simak="${r.id}" aria-label="Simak ${escapeHtml(r.name)}">Simak</button></div>`).join('')}</section>` : '';
}
// Di baris rekaman Hafalanku: tombol telinga, atau keadaan permintaannya
function reviewAskButton(url, index, range) {
  return canAskReview() && ownAudioPath(url) && !recordingReview(url)
    ? `<button class="icon-btn" data-ask-review="${index}" aria-label="Minta teman menyimak ayat ${range}">${icon('ear', 20)}</button>` : '';
}
function reviewRow(url) {
  const r = url && recordingReview(url);
  if (!r) return '';
  const name = escapeHtml(r.name);
  const [action, text] = r.status === 'waiting' ? ['manage-review', `Menunggu ${name} menyimak`]
    : r.status === 'declined' ? ['other', `${name} belum bisa menyimak`]
    : ['result', r.notes.length ? `${r.notes.length} catatan dari ${name}` : `Sudah lancar, kata ${name}`];
  return `<button class="review-row" data-${action}="${r.id}">${avatar(r.name)}<span>${text}</span>${icon('next', 16)}</button>`;
}

const reviewActions = {
  simak: openSimak,
  result: openReviewResult,
  manageReview: openManageReview,
  other: id => { const r = _reviews.mine.find(r => r.id === id); openAskReview(r, null, r.member); },
  decline: async (id, button) => {
    const { name } = _reviews.asked.find(r => r.id === id);
    if (await whileBusy(button, () => changeReview('review_decline', { p_id: id }))) showToast(`${name} dikabari supaya bisa pilih teman lain`);
  },
  cancel: (id, button) => whileBusy(button, () => changeReview('review_cancel', { p_paths: [_reviews.mine.find(r => r.id === id).path] })),
  wait: id => {
    localStorage.setItem(REVIEW_WAIT, JSON.stringify({ ...Object.fromEntries(Object.entries(waitingUntil()).filter(([key]) => _reviews.mine.some(r => r.id === key))), [id]: localDateStr() }));
    showToast(`Oke, ${_reviews.mine.find(r => r.id === id).name} masih bisa menyimak`);
    renderReviewCards();
  },
  thanked: (id, button) => whileBusy(button, () => changeReview('review_thanks_seen', { p_id: id })),
};
// Return true kalau tombolnya milik fitur ini
function runReviewAction(button) {
  const key = Object.keys(reviewActions).find(k => k in button.dataset);
  if (key) reviewActions[key](button.dataset[key], button);
  return !!key;
}
document.getElementById('review-cards').addEventListener('click', e => {
  const button = e.target.closest('button');
  if (button) runReviewAction(button);
});

// ── Meminta ──
// recording = { path, surah, from, to, seconds }; notMember = teman yang tadi belum bisa
function openAskReview(recording, onSent, notMember) {
  const friends = reviewFriends();
  if (!friends.length) { showToast('Belum ada teman di lingkaranmu'); return; }
  let picked = friends.find(m => m.id !== notMember) || friends[0];
  const rows = () => friends.map(m => `<button class="pick-row" data-friend="${m.id}" aria-pressed="${m === picked}">${avatar(m.name)}<span><b>${escapeHtml(m.name)}</b></span><i>${icon('check', 15)}</i></button>`).join('')
    + `<p class="review-lock">${icon('lock', 16)}<span>Hanya ${escapeHtml(picked.name)} yang bisa mendengar rekaman ini</span></p>`;
  openPickSheet({
    title: 'Siapa yang menyimak?', note: `${reviewRange(recording)}, ${durationText(recording.seconds)}`, body: rows(),
    footer: `<button class="btn-primary" data-send-review>Kirim ke ${escapeHtml(picked.name)}</button>`,
    onClick: async (d, button) => {
      if (d.friend) {
        picked = friends.find(m => m.id === d.friend);
        redraw(document.querySelector('#pick-sheet .sheet-body'), rows());
        document.querySelector('#pick-sheet [data-send-review]').textContent = `Kirim ke ${picked.name}`;
        return;
      }
      const { path, surah, from, to, seconds } = recording, friend = picked;
      if (!await whileBusy(button, () => changeReview('review_ask', { p_member: friend.id, p_path: path, p_surah: surah, p_from: from, p_to: to, p_seconds: Math.round(seconds || 0) }))) return;
      pushReview(_reviews.mine.find(r => r.path === path)?.id, 'minta');
      closePickSheet();
      if (onSent) onSent(friend); else showToast(`Rekamanmu sudah dikirim ke ${friend.name}`);
    },
  });
}
// Dari baris rekaman di Hafalanku
function askReviewFor(surah, index) {
  const r = hafalanEntry(surah).recordings[index];
  openAskReview({ path: ownAudioPath(r.audioUrl), surah, from: r.from, to: r.to, seconds: r.duration });
}
const reviewDuo = (first, second, mark) => `<div class="review-duo" aria-hidden="true">${avatar(first)}${avatar(second)}<i>${icon(mark, 20)}</i></div>`;
// Tombol di layar selesai setoran; buttons = tombol layar selesainya, dipakai lagi setelah terkirim
function finishReview(surah, recording, buttons) {
  const path = ownAudioPath(recording?.audioUrl);
  if (!path || !canAskReview()) return null;
  return () => openAskReview({ path, surah, from: recording.from, to: recording.to, seconds: recording.duration }, friend => showFinish(learnRoot, {
    art: reviewDuo(circleMe().name, friend.name, 'ear'), title: `Rekamanmu sudah dikirim ke ${escapeHtml(friend.name)}`,
    note: 'Nanti kamu dikabari setelah selesai disimak', buttons, quiet: true,
  }));
}
function openManageReview(id) {
  const r = _reviews.mine.find(r => r.id === id);
  openPickSheet({
    title: `Menunggu ${escapeHtml(r.name)}`, note: `${reviewRange(r)}, dikirim ${relativeDay(reviewDay(r))}`, body: '',
    footer: '<button class="btn-secondary review-cancel" data-cancel-review>Batalkan permintaan</button>',
    onClick: async (d, button) => {
      if (!await whileBusy(button, () => changeReview('review_cancel', { p_paths: [r.path] }))) return;
      closePickSheet();
      showToast('Permintaan dibatalkan');
    },
  });
}

// ── Layar simak dan layar hasil ──
const simakRoot = document.getElementById('simak-session');
const simakAudio = new Audio(), voiceAudio = new Audio();
let simak = null; // { mode: 'simak' | 'hasil', review, state, ayahs, notes, ... }

function openSimakScreen(mode, review, notes) {
  const keep = hkDetailSurah; // kembali ke detail surahnya setelah ditutup
  closeStreakScreens(false);
  simak = { mode, review, notes, state: 'load', voices: {} };
  openNightScreen('simak-session', () => {
    if (keep && currentPage === 'hafalanku') hkKeepDetail = keep;
    stopSimakAudio();
    [simakAudio, voiceAudio].forEach(a => { a.removeAttribute('src'); a.load(); });
    simak.urls?.forEach(url => URL.revokeObjectURL(url));
    if (simak.mode === 'simak' && !simak.sent && simak.notes.length) reviewDrafts.set(simak.review.id, simak.notes);
    simak = null;
  });
  loadSimak();
}
function openSimak(id) {
  const review = _reviews?.asked.find(r => r.id === id);
  if (review) openSimakScreen('simak', review, reviewDrafts.get(id) || []);
}
function openReviewResult(id) {
  const review = _reviews?.mine.find(r => r.id === id);
  if (!review) return;
  openSimakScreen('hasil', review, review.notes);
  if (!review.seen) changeReview('review_seen', { p_id: id });
}
async function loadSimak() {
  const s = simak;
  s.state = 'load';
  renderSimak();
  simakRoot.querySelector('[data-back]').focus({ preventScroll: true });
  try {
    const [text, audio] = await Promise.all([loadDynamicSurah(s.review.surah), downloadReviewAudio(s.review.path).catch(e => { if (s.mode === 'simak') throw e; })]);
    if (simak !== s) return;
    s.ayahs = text.ayahs.slice(s.review.from - 1, s.review.to);
    if (audio) {
      simakAudio.src = simakUrl(audio);
      voicedFrames(audio).then(frames => { s.frames = frames; });
    }
    s.hasAudio = !!audio;
    s.length = s.review.seconds || 1;
    s.state = 'ready';
    // Dimuat duluan: iPhone hanya mau memutar suara yang sudah siap saat diketuk
    if (s.mode === 'hasil') s.notes.filter(n => n.voice).forEach(n => downloadReviewAudio(n.voice).then(blob => { if (simak === s) s.voices[n.voice] ||= simakUrl(blob); }).catch(() => {}));
  } catch (e) {
    console.warn('Simakan belum bisa dimuat:', e);
    if (simak !== s) return;
    s.state = 'fail';
    loadReviews().then(() => {
      if (simak !== s || s.mode !== 'simak' || _reviews.asked.some(r => r.id === s.review.id && r.status === 'waiting')) return;
      showToast('Permintaan ini sudah dibatalkan', 3500);
      closeLayer();
    });
  }
  renderSimak();
}
function simakUrl(blob) {
  const url = URL.createObjectURL(blob);
  (simak.urls ||= []).push(url);
  return url;
}

// ── Letak kata di rekaman ──
const FRAME = .05; // detik
// Berapa detik suara yang sudah terdengar sampai tiap potongan waktu; jeda tidak dihitung. null kalau tidak bisa dibaca
async function voicedFrames(blob) {
  try {
    const data = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await blob.arrayBuffer());
    const samples = data.getChannelData(0), size = Math.round(data.sampleRate * FRAME), levels = [];
    for (let i = 0; i < samples.length; i += size) {
      let sum = 0;
      for (let k = i; k < Math.min(i + size, samples.length); k++) sum += samples[k] ** 2;
      levels.push(Math.sqrt(sum / size));
    }
    const loud = [...levels].sort((a, b) => a - b)[Math.floor(levels.length * .95)] * .12;
    let heard = 0;
    return levels.map(level => heard += level > loud ? 1 : 0);
  } catch (e) { return null; }
}
// Perkiraan detik sebuah kata: bagian huruf sebelum kata itu, dicocokkan dengan bagian suara di rekaman
function wordTime(ayah, word) {
  const letters = w => w.replace(/[^\u0621-\u064A\u0671]/g, '').length;
  let before = 0, total = 0;
  simak.ayahs.forEach(a => a.words.forEach((w, i) => {
    if (a.n < ayah || (a.n === ayah && i < word)) before += letters(w);
    total += letters(w);
  }));
  const share = before / total, frames = simak.frames, heard = frames?.at(-1);
  return heard ? Math.max(0, frames.findIndex(n => n > share * heard)) * FRAME : share * simak.length;
}
// Posisi pemutar saat katanya diketuk hanya dipakai kalau masuk akal; 0 = pakai perkiraan
function markTime(ayah, word, playing) {
  const now = simakAudio.currentTime, far = Math.abs(now - wordTime(ayah, word));
  return far <= (playing ? Math.max(10, simak.length * .15) : 4) ? Math.max(0, now - MARK_LEAD) : 0;
}
function noteTime(note) {
  // Beberapa kata dengan waktu yang sama persis ditandai saat rekamannya dijeda
  const known = note.at && !simak.notes.some(n => n !== note && n.at === note.at);
  return known ? note.at : Math.max(0, wordTime(note.ayah, note.word) - MARK_LEAD);
}

const sortNotes = notes => notes.sort((a, b) => a.ayah - b.ayah || a.word - b.word);
const noteWord = n => ayahText({ words: [simak.ayahs.find(a => a.n === n.ayah)?.words[n.word] || ''] });
// Kata yang diberi catatan bernomor sama dengan daftarnya
function simakPaper(tappable) {
  return `<div class="simak-paper">${simak.ayahs.map(a => `<p lang="ar" dir="rtl">${a.words.map((w, i) => {
    const no = simak.notes.findIndex(n => n.ayah === a.n && n.word === i) + 1, open = simak.open?.ayah === a.n && simak.open.word === i;
    const look = `simak-word${no ? ' on' : ''}${open ? ' now' : ''}`, text = ayahText({ words: [w] }) + (no ? `<sup>${no}</sup>` : '');
    return tappable ? `<button class="${look}" data-word="${a.n}-${i}">${text}</button>` : `<span class="${look}">${text}</span>`;
  }).join(' ')} <span class="ayah-end" lang="id">${a.n}</span></p>`).join('')}</div>`;
}
const simakPlayer = () => `<div class="simak-player"><button class="simak-play" data-play></button><input type="range" min="0" max="${simak.length}" step="any" data-seek aria-label="Posisi rekaman"><small></small><button class="simak-rewind" data-rewind aria-label="Mundur 5 detik">−5</button></div>`;
const smallPlay = on => icon(on ? 'pause' : 'play', 15);
function renderSimak() {
  const { mode, review: r, state, notes, busy } = simak, hearing = mode === 'simak', name = escapeHtml(r.name), [, range] = reviewRange(r).split(' ayat ');
  const scroll = simakRoot.querySelector('.simak-body')?.scrollTop || 0;
  const head = `<div class="night-head"><button class="icon-btn" data-back aria-label="Tutup">${icon('close')}</button><b>${hearing ? `Simak ${name}` : 'Hasil simakan'}</b><small>${surahName(r.surah)}, ayat ${range}</small></div>`;
  let body;
  if (state !== 'ready') body = `<div class="simak-center">${state === 'load' ? '<p role="status">Memuat rekaman…</p>' : '<h2>Rekamannya belum bisa dimuat</h2><p>Cek internetmu, lalu coba lagi.</p><button class="btn-secondary" data-reload>Coba lagi</button>'}</div>`;
  else if (hearing) body = `${simakPlayer()}
    <p class="simak-hint">Ada yang keliru? Ketuk katanya untuk memberi catatan</p>${simakPaper(true)}
    ${notes.length ? `<div class="simak-notes"><h3>Catatanmu</h3>${notes.map((n, i) => `<button class="simak-note" data-note="${i}" aria-label="Ubah catatan ${i + 1}, ${MISTAKES[n.kind]}"><i>${i + 1}</i><span><b>${MISTAKES[n.kind]}</b>${n.text ? `<small>${escapeHtml(n.text)}</small>` : ''}${n.seconds ? `<small class="with-voice">${icon('mic', 14)}Suara ${clock(n.seconds)}</small>` : ''}</span><strong lang="ar" dir="rtl">${noteWord(n)}</strong>${icon('edit', 18)}</button>`).join('')}</div>` : ''}
    <div class="simak-foot"><button class="btn-primary" data-send${busy ? ' disabled' : ''}>${busy ? 'Mengirim…' : notes.length ? `Kirim ${notes.length} catatan` : 'Sudah lancar'}</button></div>`;
  else body = `<div class="simak-from">${avatar(r.name)}<h2>${notes.length ? `${notes.length} catatan dari ${name}` : `Alhamdulillah, kata ${name} sudah lancar`}</h2></div>${simak.hasAudio ? simakPlayer() : ''}
    ${notes.length ? `<div class="simak-notes">${notes.map((n, i) => `<div class="simak-note tall${n.voice ? ' voiced' : ''}"><i>${i + 1}</i><span><b>${MISTAKES[n.kind]}</b>${n.text ? `<small>${escapeHtml(n.text)}</small>` : ''}</span><strong lang="ar" dir="rtl">${noteWord(n)}</strong>
      <div><button data-mine="${i}">${smallPlay(false)}Bacaanmu</button>${n.voice ? `<button data-voice="${i}">${smallPlay(false)}Suara ${name} ${clock(n.seconds)}</button>` : ''}</div></div>`).join('')}</div>` : ''}${simakPaper(false)}
    <div class="simak-foot">${notes.length ? `<button class="btn-secondary" data-back>Selesai</button><button class="btn-primary" data-repeat="${notes[0].ayah}">Ulangi ayat ${notes[0].ayah}</button>`
      : `${r.thanks ? '' : '<button class="btn-secondary" data-thanks>Bilang makasih</button>'}<button class="btn-primary" data-back>Selesai</button>`}</div>`;
  redraw(simakRoot, `${head}<div class="simak-body">${body}</div>`);
  simakRoot.querySelector('.simak-body').scrollTop = scroll;
  drawSimakPlayer();
}

// ── Pemutar ──
function drawSimakPlayer() {
  const player = simakRoot.querySelector('.simak-player');
  if (!simak || !player) return;
  const button = player.querySelector('[data-play]'), slider = player.querySelector('input'), on = !simakAudio.paused, now = simakAudio.currentTime;
  if (button.dataset.play !== String(on)) {
    button.dataset.play = on;
    button.innerHTML = icon(on ? 'pause' : 'play');
    button.setAttribute('aria-label', `${on ? 'Jeda' : 'Putar'} rekaman`);
  }
  slider.value = now;
  slider.setAttribute('aria-valuetext', `${clock(now)} dari ${clock(simak.length)}`);
  player.querySelector('small').textContent = `${clock(now)} / ${clock(Math.round(simak.length))}`;
}
['play', 'pause', 'timeupdate', 'durationchange', 'seeked'].forEach(type => simakAudio.addEventListener(type, () => {
  if (!simak) return;
  if (type === 'durationchange' && isFinite(simakAudio.duration)) {
    simak.length = simakAudio.duration;
    const slider = simakRoot.querySelector('[data-seek]');
    if (slider) slider.max = simak.length;
  }
  if (type === 'pause') setSnippet(null);
  drawSimakPlayer();
}));
const playSimak = () => simakAudio.play().catch(e => { if (e.name !== 'AbortError') showToast('Rekaman belum bisa diputar. Coba lagi'); });
// Di layar hasil, tombol yang sedang berbunyi berubah jadi tombol jeda
function setSnippet(button) {
  if (!simak) return;
  simakRoot.querySelectorAll('[data-mine], [data-voice]').forEach(b => { b.querySelector('svg').outerHTML = smallPlay(b === button); });
  simak.sounding = button;
}
voiceAudio.addEventListener('pause', () => { if (simak && !simak.open) setSnippet(null); drawVoice(); });
voiceAudio.addEventListener('play', () => drawVoice());
function stopSimakAudio() {
  simakAudio.pause();
  voiceAudio.pause();
}
async function playSnippet(button) {
  const wasOn = simak.sounding === button, s = simak;
  stopSimakAudio();
  setSnippet(null);
  if (wasOn) return;
  const note = s.notes[button.dataset.mine ?? button.dataset.voice];
  if ('mine' in button.dataset) {
    if (!simakAudio.src) { showToast('Rekamanmu belum bisa dimuat. Coba buka lagi'); return; }
    // jeda sebelumnya baru dikabarkan browser setelah ini, jadi tandai setelah mulai berbunyi
    simakAudio.currentTime = noteTime(note);
    await playSimak();
    if (simak !== s || simakAudio.paused) return;
    setSnippet(button); // terus berbunyi sampai dijeda
    return;
  }
  button.disabled = true;
  try {
    s.voices[note.voice] ||= simakUrl(await downloadReviewAudio(note.voice));
    if (simak !== s) return;
    voiceAudio.src = s.voices[note.voice];
    await voiceAudio.play();
    if (simak === s) setSnippet(button);
  } catch (e) {
    if (e.name !== 'AbortError') showToast('Suaranya belum bisa diputar. Cek koneksi, lalu coba lagi');
  } finally { button.disabled = false; }
}

simakRoot.addEventListener('input', e => {
  if (!('seek' in e.target.dataset)) return;
  simakAudio.currentTime = +e.target.value;
  drawSimakPlayer();
});
simakRoot.addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button || !simak) return;
  const d = button.dataset;
  if ('back' in d) closeLayer();
  else if ('reload' in d) loadSimak();
  else if ('play' in d) { if (simakAudio.paused) playSimak(); else simakAudio.pause(); }
  else if ('rewind' in d) { simakAudio.currentTime = Math.max(0, simakAudio.currentTime - 5); drawSimakPlayer(); }
  else if (d.word) openNoteSheet(...d.word.split('-').map(Number));
  else if (d.note) { const n = simak.notes[d.note]; openNoteSheet(n.ayah, n.word); }
  else if (d.mine || d.voice) playSnippet(button);
  else if ('send' in d) sendReview();
  else if ('thanks' in d) whileBusy(button, sayThanks);
  else if (d.repeat) { const { surah } = simak.review; navTo('hafalanku'); openLearning(surah, +d.repeat); }
});
async function sayThanks() {
  const { id, name } = simak.review;
  if (!await changeReview('review_seen', { p_id: id, p_thanks: true })) return;
  pushReview(id, 'makasih');
  showToast(`Terima kasihmu terkirim ke ${name}`);
  closeLayer();
}

// ── Lembar catatan ──
// Salinan catatan disimpan di simak.open; baru masuk daftar setelah "Simpan catatan"
function openNoteSheet(ayah, word) {
  const s = simak, saved = s.notes.find(n => n.ayah === ayah && n.word === word), resume = !simakAudio.paused;
  if (s.busy) return;
  const note = s.open = saved ? { ...saved } : { ayah, word, kind: 0, text: '', at: markTime(ayah, word, resume) };
  simakAudio.pause();
  renderSimak(); // katanya ditandai kuning
  const kinds = () => MISTAKES.map((label, i) => `<button class="pick-row" data-kind="${i}" aria-pressed="${i === note.kind}"><span><b>${label}</b></span><i>${icon('check', 15)}</i></button>`).join('');
  openPickSheet({
    title: 'Apa yang keliru?', note: `Ayat ${ayah}`,
    body: `<div class="note-word" lang="ar" dir="rtl">${noteWord(note)}</div><div data-kinds>${kinds()}</div>
      <label class="note-field">Catatan, kalau perlu<textarea id="simak-text" rows="2" maxlength="160" placeholder="Tulis di sini">${escapeHtml(note.text)}</textarea></label><div data-voice-box></div>`,
    footer: `<button class="btn-primary" data-save>Simpan catatan</button>${saved ? '<button class="text-btn danger wide" data-drop>Hapus catatan</button>' : ''}`,
    onInput: input => { note.text = input.value; },
    onClick: async (d, button) => {
      if (d.kind) { note.kind = +d.kind; redraw(document.querySelector('#pick-sheet [data-kinds]'), kinds()); }
      else if ('record' in d) whileBusy(button, startVoice);
      else if ('stopVoice' in d) stopVoice();
      else if ('hearVoice' in d) hearVoice();
      else if ('dropVoice' in d) { voiceAudio.pause(); Object.assign(note, { blob: null, path: null, seconds: 0 }); drawVoice('[data-record]'); }
      else if ('save' in d) {
        await whileBusy(button, stopVoice);
        if (s.open !== note) return;
        note.text = note.text.trim();
        s.notes = sortNotes([...s.notes.filter(n => n !== saved), note]);
        closePickSheet();
      } else if ('drop' in d) { s.notes = s.notes.filter(n => n !== saved); closePickSheet(); }
    },
    onClose: () => {
      dropRecorder();
      voiceAudio.pause();
      s.open = null;
      if (simak !== s || !simakRoot.classList.contains('open')) return;
      renderSimak();
      simakRoot.querySelector(`[data-word="${ayah}-${word}"]`)?.focus({ preventScroll: true });
      if (resume) playSimak();
    },
  });
  drawVoice();
  focusSheet();
}
// Fokus ke lembarnya, bukan ke baris pertama
function focusSheet() {
  const card = document.querySelector('#pick-sheet .sheet-card');
  card.tabIndex = -1;
  card.focus({ preventScroll: true });
}

// ── Catatan suara ──
let voiceTake = null; // { recorder, stream, began, timer, done }
function drawVoice(focus) {
  const box = document.querySelector('#pick-sheet [data-voice-box]'), note = simak?.open;
  if (!box || !note) return;
  const on = !voiceAudio.paused;
  box.innerHTML = voiceTake ? `<div class="note-voice on"><i></i><b role="status">Merekam</b><span data-time>0:00</span><button data-stop-voice>Selesai</button></div>`
    : note.blob ? `<div class="note-voice"><button class="simak-play" data-hear-voice aria-label="${on ? 'Jeda' : 'Putar'} catatan suara">${icon(on ? 'pause' : 'play', 17)}</button><b>Catatan suara</b><span>${clock(note.seconds)}</span><button class="icon-btn" data-drop-voice aria-label="Hapus catatan suara">${icon('trash', 19)}</button></div>`
    : `<button class="note-voice add" data-record>${icon('mic', 20)}Rekam catatan suara</button>`;
  if (focus) box.querySelector(focus)?.focus({ preventScroll: true });
}
async function startVoice() {
  const note = simak.open;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (e) {
    showToast(speechErrorText(e.name === 'NotFoundError' ? 'audio-capture' : 'not-allowed'), 5000);
    return;
  }
  if (simak?.open !== note) { stream.getTracks().forEach(t => t.stop()); return; } // lembarnya keburu ditutup
  const recorder = new MediaRecorder(stream), chunks = [], began = Date.now(), take = voiceTake = { recorder, stream };
  recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  take.done = new Promise(done => {
    recorder.onstop = async () => {
      clearInterval(take.timer);
      stream.getTracks().forEach(t => t.stop());
      const blob = recordedBlob(recorder, chunks), silent = !take.dropped && (!blob.size || await isSilentAudio(blob)); // hafal.js
      if (voiceTake === take) voiceTake = null;
      if (!take.dropped) {
        if (silent) showToast('Suaranya tidak terdengar. Coba rekam lagi');
        else Object.assign(note, { blob, path: null, seconds: Math.min(VOICE_MAX, Math.max(1, Math.round((take.ended - began) / 1000))) });
        drawVoice(silent ? '[data-record]' : '[data-hear-voice]');
      }
      done();
    };
  });
  recorder.start();
  take.timer = setInterval(() => {
    const seconds = (Date.now() - began) / 1000, time = document.querySelector('#pick-sheet [data-voice-box] [data-time]');
    if (time) time.textContent = clock(seconds);
    if (seconds >= VOICE_MAX) stopVoice();
  }, 200);
  drawVoice('[data-stop-voice]');
}
async function stopVoice() {
  const take = voiceTake;
  if (!take) return;
  take.ended ||= Date.now();
  if (take.recorder.state !== 'inactive') take.recorder.stop();
  await take.done;
}
// Lembarnya ditutup tanpa disimpan: rekaman suaranya dibuang
function dropRecorder() {
  const take = voiceTake;
  if (!take) return;
  voiceTake = null;
  take.dropped = true;
  clearInterval(take.timer);
  if (take.recorder.state !== 'inactive') take.recorder.stop();
}
function hearVoice() {
  const note = simak.open;
  if (!voiceAudio.paused) { voiceAudio.pause(); return; }
  voiceAudio.src = simakUrl(note.blob);
  voiceAudio.play().then(() => drawVoice('[data-hear-voice]')).catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  stopVoice();
  simakAudio.pause();
});

// ── Kirim hasil ──
async function sendReview() {
  const s = simak, { review, notes } = s;
  if (s.busy) return;
  s.busy = true;
  stopSimakAudio();
  renderSimak();
  try {
    // Yang sudah terunggah tidak diunggah lagi kalau pengirimannya diulang
    for (const [i, n] of notes.entries()) if (n.blob && !n.path) n.path = ownAudioPath(await uploadSetoranAudio(`${currentUser.id}/simak_${Date.now()}_${i}`, n.blob));
    _reviewRequest++;
    const data = await callCircle('review_send', { p_id: review.id, p_notes: notes.map(({ ayah, word, kind, text, at, path, seconds }) => ({ ayah, word, kind, text, at: Math.round(at * 10) / 10, ...(path && { voice: path, seconds }) })) });
    s.sent = true;
    reviewDrafts.delete(review.id);
    setReviews(data);
    pushReview(review.id, 'hasil');
  } catch (e) {
    console.warn('Hasil simakan gagal dikirim:', e);
    s.busy = false;
    if (e.message === 'GONE' || e.message === 'NOT_ALLOWED') {
      s.sent = true; // catatannya tidak disimpan lagi
      reviewDrafts.delete(review.id);
      deleteAudioFiles(notes.map(n => n.path).filter(Boolean).map(p => `/${AUDIO_BUCKET}/${p}`));
      loadReviews();
      showToast('Permintaan ini sudah dibatalkan', 3500);
      if (simak === s) closeLayer();
      return;
    }
    showToast('Belum terkirim. Cek koneksi, lalu coba lagi', 3500);
    if (simak === s) renderSimak();
    return;
  }
  if (simak !== s) return;
  const me = circleMe().name, name = escapeHtml(review.name);
  showFinish(simakRoot, {
    art: reviewDuo(me, review.name, 'check'), title: `Jazakumullahu khairan, ${escapeHtml(me)}`,
    note: notes.length ? `${notes.length} catatanmu sudah sampai ke ${name}` : `${name} pasti senang bacaannya sudah lancar`,
    buttons: [['Selesai', closeLayer]], quiet: true,
  });
}
