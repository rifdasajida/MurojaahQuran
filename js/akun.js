// ════════════════════════════════════════════════════════════
//  AKUN: profil, unduh rekaman, dan hapus akun (dua langkah)
//  Penghapusan di server ada di supabase/hapus-akun.sql
// ════════════════════════════════════════════════════════════
Object.assign(ICONS, {
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  people: '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20a6.500 6.500 0 0 1 13 0M16 4.800a3.500 3.500 0 0 1 0 6.400M18 14.500a6.500 6.500 0 0 1 3.500 5.500"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  doc: '<path d="M6 3h8l4 4v14H6zM9 12h6M9 16h6"/>',
  exit: '<path d="M14 4H5v16h9M10 12h11m-4-4 4 4-4 4"/>',
  book: '<path d="M12 6v14M12 6C10 4.500 7 4 3 4v14c4 0 7 .5 9 2 2-1.500 5-2 9-2V4c-4 0-7 .5-9 2z"/>',
  flame: '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 .5 1.500 1 2 2 2 0-3-.5-5 1-8z"/>',
  download: '<path d="M12 4v11m-4-4 4 4 4-4M5 20h14"/>',
});
const DELETE_WORD = 'HAPUS';

const accountName = () => currentUser.user_metadata?.full_name || currentUser.user_metadata?.name || currentUser.email?.split('@')[0] || 'Akun';
// Langkah hapus akun ikut riwayat browser, jadi tombol kembali di HP mundur satu langkah
const accountStep = () => history.state?.page === 'akun' ? history.state.step || 0 : 0;

let _recordingFiles = null; // daftar file rekaman; null = belum atau gagal dihitung
let _zipLink = null;        // { url, name } setelah rekaman selesai disiapkan
let _zipText = '';          // status saat rekaman sedang disiapkan

const accountHead = (title, note, backLabel) => `<div class="page-night detail"><button class="icon-btn" data-back aria-label="${backLabel}">${icon('back')}</button><h2>${title}</h2><p>${note}</p></div>`;

const accountBack = `<button class="icon-btn" data-back aria-label="Kembali">${icon('back')}</button>`;
// Dibuka langsung dari alamatnya: tidak ada halaman sebelumnya di aplikasi
const leaveAccount = () => history.state?.fromApp ? history.back() : navTo('beranda');

function accountHtml() {
  const name = accountName();
  const link = (url, name, label) => `<a href="${url}" target="_blank" rel="noopener">${icon(name, 20)}<span>${label}</span>${icon('next', 18)}</a>`;
  return `<div class="page-night account-top">${accountBack}<div class="account-head"><span class="account-avatar" aria-hidden="true">${escapeHtml(name.substring(0, 2).toUpperCase())}</span><div><h2>${escapeHtml(name)}</h2><p class="page-note">${escapeHtml(currentUser.email || '')}</p></div></div></div>
    <div class="page-sheet"><div class="soft-card account-list">${link('/privacy.html', 'lock', 'Kebijakan privasi')}${link('/terms.html', 'doc', 'Syarat layanan')}<button data-logout>${icon('exit', 20)}<span>Keluar</span></button></div>
      <button class="text-btn danger wide" data-step="1">Hapus akun</button><p class="device-code">Kode perangkat: ${deviceCode()}</p></div>`;
}

function recordingCountText() {
  if (!_recordingFiles) return 'Semua rekaman';
  return _recordingFiles.length ? `${_recordingFiles.length} rekaman` : 'Belum ada rekaman';
}
function downloadHtml() {
  if (_recordingFiles && !_recordingFiles.length) return '';
  const body = _zipLink ? `<a class="btn-secondary" href="${_zipLink.url}" download="${_zipLink.name}">${icon('download', 18)}Simpan file rekaman</a>`
    : `<button class="btn-secondary" data-download${_zipText ? ' disabled' : ''}>${icon('download', 18)}${_zipText || 'Unduh rekaman'}</button>`;
  return `<h3 class="group-title">Mau simpan rekamanmu dulu?</h3>${body}`;
}
function deleteStepOneHtml() {
  const data = getHafalankuData();
  const ayahs = data.reduce((sum, h) => sum + h.checkedAyahs.length, 0);
  const row = (name, label, note, attr = '') => `<div>${icon(name, 20)}<span>${label}<small${attr}>${note}</small></span></div>`;
  return `${accountHead('Hapus akun', 'Langkah 1 dari 2', 'Kembali ke akun')}
    <div class="page-sheet"><h3 class="group-title">Yang ikut terhapus</h3>
      <div class="soft-card account-list">${row('book', 'Hafalan', data.length ? `${ayahs} ayat di ${data.length} surah` : 'Belum ada hafalan')}${row('mic', 'Rekaman setoran', recordingCountText(), ' data-count')}${row('flame', 'Streak dan riwayat', `${getActivityDates().length} hari aktif`)}${_circle ? row('people', 'Lingkaran teman', `Kamu keluar dari ${escapeHtml(_circle.name)}`) : ''}${row('user', 'Nama dan email', escapeHtml(currentUser.email || ''))}</div>
      <div data-download-area aria-live="polite">${downloadHtml()}</div>
      <button class="btn-primary account-next" data-step="2">Lanjut</button></div>`;
}
function deleteStepTwoHtml() {
  return `${accountHead('Hapus akun', 'Langkah 2 dari 2', 'Kembali ke langkah 1')}
    <div class="page-sheet"><label class="group-title" for="delete-word">Ketik ${DELETE_WORD} untuk memastikan</label>
      <p class="page-note" id="delete-note">Setelah ini, datamu tidak bisa dikembalikan, termasuk oleh kami.</p>
      <input class="search-box delete-word" id="delete-word" aria-describedby="delete-note" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false">
      <button class="btn-primary btn-delete" data-delete disabled>Hapus akun selamanya</button>
      <button class="btn-secondary" data-cancel>Batal</button></div>`;
}

// Dipanggil navTo (termasuk lewat tombol kembali) dan setelah data login dimuat
function showAkunPage() {
  const root = document.getElementById('akun-root');
  const step = currentUser ? accountStep() : 0;
  const typed = document.getElementById('delete-word')?.value;
  redraw(root, !currentUser
    ? `<div class="account-guest">${accountBack}</div><div class="empty-state"><h3>Kamu belum masuk</h3><p>Masuk untuk melihat akunmu.</p><button class="btn-primary" data-login>Masuk</button></div>`
    : [accountHtml, deleteStepOneHtml, deleteStepTwoHtml][step]());
  if (step === 1 && !_recordingFiles) countRecordings();
  if (step === 2 && typed) { document.getElementById('delete-word').value = typed; checkDeleteWord(); }
}
function openAccountStep(step) {
  history.pushState({ page: 'akun', layer: true, step }, '', '#akun');
  showAkunPage();
  document.getElementById('app').scrollTo({ top: 0, behavior: 'instant' });
  document.querySelector(step === 2 ? '#delete-word' : '#akun-root [data-back]').focus({ preventScroll: true });
}
function checkDeleteWord() {
  const ok = document.getElementById('delete-word').value.trim().toUpperCase() === DELETE_WORD;
  document.querySelector('#akun-root [data-delete]').disabled = !ok;
}

// ── File rekaman milik user ini ──
async function listRecordingFiles(limit = 1000, offset = 0) {
  const { data, error } = await sbClient.storage.from(AUDIO_BUCKET).list(currentUser.id, { limit, offset });
  if (error) throw error;
  return (data || []).map(f => f.name);
}
async function countRecordings() {
  const userId = currentUser.id;
  try {
    const all = [];
    for (let page; (page = await listRecordingFiles(1000, all.length)).length;) {
      all.push(...page);
      if (page.length < 1000) break;
    }
    if (currentUser?.id !== userId) return;
    _recordingFiles = all;
  } catch (e) {
    console.warn('Rekaman belum bisa dihitung:', e);
    return;
  }
  const count = document.querySelector('#akun-root [data-count]');
  if (count) count.textContent = recordingCountText();
  drawDownload();
}
function drawDownload(text = _zipText) {
  _zipText = text;
  const area = document.querySelector('#akun-root [data-download-area]');
  if (area) area.innerHTML = downloadHtml();
}

// ── Unduh semua rekaman jadi satu file ZIP (tanpa kompresi, karena audionya sudah terkompresi) ──
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (const b of bytes) crc = CRC_TABLE[(crc ^ b) & 255] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
// files: [{ name, bytes }]
function zipBlob(files) {
  const parts = [], central = [];
  let offset = 0;
  const now = new Date();
  const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1;
  const date = (now.getFullYear() - 1980) << 9 | (now.getMonth() + 1) << 5 | now.getDate();
  // Setiap angka ditulis little-endian: [nilai, jumlah byte]
  const record = fields => {
    const view = new DataView(new ArrayBuffer(fields.reduce((n, f) => n + f[1], 0)));
    let at = 0;
    fields.forEach(([value, size]) => { size === 4 ? view.setUint32(at, value, true) : view.setUint16(at, value, true); at += size; });
    return new Uint8Array(view.buffer);
  };
  files.forEach(({ name, bytes }) => {
    const fileName = new TextEncoder().encode(name);
    const info = [[20, 2], [0x800, 2], [0, 2], [time, 2], [date, 2], [crc32(bytes), 4], [bytes.length, 4], [bytes.length, 4], [fileName.length, 2], [0, 2]];
    const head = record([[0x04034B50, 4], ...info]);
    central.push(record([[0x02014B50, 4], [20, 2], ...info, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]]), fileName);
    parts.push(head, fileName, bytes);
    offset += head.length + fileName.length + bytes.length;
  });
  const size = central.reduce((n, p) => n + p.length, 0);
  const end = record([[0x06054B50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [offset, 4], [0, 2]]);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}

// { namaFile: "Al-Mulk ayat 1-5 2026-12-26" } dari catatan setoran
async function recordingLabels() {
  const labels = {};
  const add = (url, surah, from, to, date) => {
    const path = ownAudioPath(url);
    if (path) labels[path.split('/').pop()] = `${surah} ayat ${from}-${to} ${(date || '').slice(0, 10)}`.replace(/[\\/:*?"<>|]/g, '').trim();
  };
  getHafalankuData().forEach(h => h.recordings.forEach(r => add(r.audioUrl, surahName(h.surahNum), r.from, r.to, r.date)));
  const { data } = await sbClient.from('setoran').select('*').eq('user_id', currentUser.id);
  (data || []).forEach(s => add(s.audio_url, s.surah_name, s.ayat_dari, s.ayat_ke, s.date));
  return labels;
}
async function downloadRecordings() {
  if (_zipText) return;
  drawDownload('Menyiapkan rekaman…');
  try {
    if (!_recordingFiles) await countRecordings();
    if (!_recordingFiles) throw new Error('Daftar rekaman gagal dimuat');
    const labels = await recordingLabels();
    const used = new Set(), files = [];
    for (const file of _recordingFiles) {
      drawDownload(`Menyiapkan ${files.length + 1} dari ${_recordingFiles.length}…`);
      const { data, error } = await sbClient.storage.from(AUDIO_BUCKET).download(`${currentUser.id}/${file}`);
      if (error) throw error;
      const audio = await withRealAudioType(data);
      const base = labels[file] || (file.startsWith('simak_') ? 'Catatan suara untuk teman' : '') || file.replace(/\.\w+$/, '');
      const ext = audio.type.startsWith('audio/mp4') ? 'm4a' : 'webm';
      let name = `${base}.${ext}`;
      for (let i = 2; used.has(name); i++) name = `${base} (${i}).${ext}`;
      used.add(name);
      files.push({ name, bytes: new Uint8Array(await audio.arrayBuffer()) });
    }
    _zipLink = { url: URL.createObjectURL(zipBlob(files)), name: `Rekaman SmartMurojaah ${localDateStr()}.zip` };
    drawDownload('');
    document.querySelector('#akun-root [data-download-area] a')?.click(); // kalau diblokir browser, tombolnya tetap ada
  } catch (e) {
    console.warn('Unduh rekaman gagal:', e);
    reportProblem('Rekaman gagal diunduh', e);
    drawDownload('');
    showToast('Rekaman belum bisa diunduh. Cek koneksi, lalu coba lagi');
  }
}

// ── Hapus akun ──
// Server membalas false selama masih ada file rekaman, true kalau akunnya sudah terhapus.
async function requestAccountDeletion() {
  const { data, error } = await sbClient.rpc('delete_my_account');
  if (error) throw error;
  return data === true;
}
async function deleteAccount() {
  let filesRemoved = false;
  clearTimeout(_activitySyncTimeout); // jangan sampai data terkirim lagi setelah dihapus
  clearTimeout(_hafalankuSyncTimeout);
  drawCover('working');
  try {
    // Server ditanya dulu sebelum ada file yang disentuh: kalau gagal di sini, semua data masih utuh
    let deleted = await requestAccountDeletion();
    if (!deleted) {
      for (let files; (files = await listRecordingFiles(100)).length;) {
        filesRemoved = true; // kalau koneksi putus di sini, server bisa saja sudah menghapusnya
        const { data, error } = await sbClient.storage.from(AUDIO_BUCKET).remove(files.map(f => `${currentUser.id}/${f}`));
        if (error) throw error;
        if (!data?.length) throw new Error('File rekaman tidak terhapus');
      }
      deleted = await requestAccountDeletion();
    }
    if (!deleted) throw new Error('Masih ada rekaman yang belum terhapus');
  } catch (e) {
    console.error('Hapus akun gagal:', e);
    reportProblem('Hapus akun gagal', e);
    _recordingFiles = null;
    drawCover('failed', filesRemoved);
    return;
  }
  _accountDeleted = true;
  Object.keys(localStorage).filter(k => k.startsWith('murajaah_')).forEach(k => localStorage.removeItem(k));
  sessionStorage.setItem('murajaah_auth_uid', '');
  currentUser = null; // sinkronisasi yang tertunda ikut berhenti
  drawCover('done');
  await forgetPush(); // pengingat.js
  try { await sbClient.auth.signOut({ scope: 'local' }); } catch (e) {}
}

const setPageInert = on => document.querySelectorAll('.topbar, #app, .bottom-nav').forEach(el => { el.inert = on; });
function drawCover(state, filesRemoved = false) {
  const cover = document.getElementById('account-cover');
  const message = (mark, title, text) => `<div class="cover-message">${mark}<h2 tabindex="-1">${title}</h2><p>${text}</p></div>`;
  cover.innerHTML = {
    working: () => message('<div class="cover-spinner" aria-hidden="true"></div>', 'Menghapus akunmu…', 'Jangan tutup halaman ini dulu, ya.'),
    failed: () => message(`<div class="cover-mark bad">${icon('alert', 34)}</div>`, 'Akunmu belum terhapus',
      filesRemoved ? 'Sebagian rekaman mungkin sudah terhapus. Coba lagi untuk menyelesaikannya.' : 'Datamu masih utuh. Cek koneksi, lalu coba lagi.')
      + `<div class="cover-actions"><button class="btn-primary btn-delete" data-retry>Coba lagi</button><button class="btn-secondary" data-leave>Kembali ke akun</button></div>`,
    done: () => message(`<div class="cover-mark">${icon('check', 34)}</div>`, 'Akunmu sudah dihapus', 'Hafalan, rekaman, dan streakmu juga sudah dihapus. Terima kasih sudah murojaah di sini.')
      + `<div class="cover-actions"><button class="btn-primary" data-home>Ke Beranda</button></div>`,
  }[state]();
  cover.classList.add('open');
  setPageInert(true);
  cover.querySelector('h2').focus({ preventScroll: true });
}
const reloadHome = () => { history.replaceState(null, '', location.pathname); location.reload(); };

document.getElementById('account-cover').addEventListener('click', e => {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  if ('retry' in d) deleteAccount();
  else if ('home' in d) reloadHome();
  else if ('leave' in d) {
    document.getElementById('account-cover').classList.remove('open');
    setPageInert(false);
    history.replaceState({ page: 'akun' }, '', '#akun');
    navTo('akun');
  }
});
document.getElementById('akun-root').addEventListener('click', e => {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  if ('back' in d) accountStep() ? history.back() : leaveAccount();
  else if ('cancel' in d) history.go(-accountStep());
  else if (d.step) openAccountStep(+d.step);
  else if ('download' in d) downloadRecordings();
  else if ('delete' in d) deleteAccount();
  else if ('logout' in d) { history.replaceState(null, '', location.pathname); doLogout(); }
  else if ('login' in d) openAuthModal();
});
document.getElementById('akun-root').addEventListener('input', e => { if (e.target.id === 'delete-word') checkDeleteWord(); });
