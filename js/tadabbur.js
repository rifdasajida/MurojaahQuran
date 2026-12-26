// ════════════════════════════════════════════════════════════
//  TADABBUR: arti, penjelasan, dan catatan untuk ayat yang sudah dihafal
//  Dibuka dari layar selesai (selesai.js) dan detail surah di Hafalanku.
//  Isi data/tadabbur diambil apa adanya dari QuranEnc.com lewat alat/ambil-tadabbur.py.
//  Syaratnya: teks tidak diubah atau dipotong, sumber dan versinya selalu ditampilkan.
// ════════════════════════════════════════════════════════════
// Bagian yang artinya utuh kalau dibaca sendiri. Kalau daftar ini diubah, jalankan alat/ambil-tadabbur.py.
const TADABBUR = {
  1: '1-7', 18: '10 23-24 28 29 45 46 49 54 58 103-104 107-108 109 110', 36: '12 33-35 36 37-40 55-58 60-61 65 71-73 77-80 82-83',
  67: '1-2 3-4 12 13-14 15 16-17 19 23 29 30', 78: '6-16 31-37 39-40', 79: '27-33 37-41 42-46', 80: '17-22 24-32 33-37 38-42',
  81: '1-14 27-29', 82: '1-5 6-8 9-12 13-19', 83: '1-6 22-26 29-36', 84: '6 7-12 16-19', 85: '11 12-16', 86: '1-4 5-8 11-14',
  87: '1-5 14-17', 88: '8-16 17-20 21-26', 89: '15-20 27-30', 90: '8-10 11-18', 91: '1-10', 92: '1-4 5-10 17-21', 93: '1-11',
  94: '1-8', 95: '1-8', 96: '1-5 6-8', 97: '1-5', 98: '5 7-8', 99: '1-8', 100: '1-11', 101: '1-11', 102: '1-8', 103: '1-3', 104: '1-9',
  105: '1-5', 106: '1-4', 107: '1-7', 108: '1-3', 109: '1-6', 110: '1-3', 111: '1-5', 112: '1-4', 113: '1-5', 114: '1-6',
};
const TADABBUR_SOURCE = 'Arti: Kementerian Agama RI (v1.0.1)<br>Penjelasan: Al-Mukhtasar, Tafsir Center for Quranic Studies (v1.0.0)<br>Sumber: <a href="https://quranenc.com" target="_blank" rel="noopener">QuranEnc.com</a>';
const TADABBUR_QUESTIONS = ['Bagian mana yang paling kena buat kamu hari ini?', 'Apa yang mau kamu lakukan setelah baca ini?', 'Ayat ini mengingatkan kamu pada apa?'];
const TADABBUR_SEEN = 'murajaah_tadabbur', TADABBUR_DRAFT = 'murajaah_tadabbur_draf';
const readStore = key => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { return {}; } };

const passageKey = p => `${p.surah}:${p.from}-${p.to}`;
const passageLabel = p => p.from === p.to ? `Ayat ${p.from}` : `Ayat ${p.from} sampai ${p.to}`;
const passageList = surah => (TADABBUR[surah] || '').split(' ').filter(Boolean).map(r => { const [from, to = from] = r.split('-').map(Number); return { surah, from, to }; });
const notesOf = p => (hafalanEntry(p.surah)?.notes || []).filter(n => n.from === p.from && n.to === p.to);
// Bagian berikutnya dari ayat yang boleh dipakai (ayahs) dan sudah hafal: yang belum pernah dibuka, lalu yang paling lama
function nextPassage(surah, ayahs) {
  const known = new Set(hafalanEntry(surah)?.checkedAyahs), allowed = new Set(ayahs), seen = readStore(TADABBUR_SEEN);
  const last = p => [seen[passageKey(p)] || '', ...notesOf(p).map(n => n.date)].sort().at(-1);
  return passageList(surah).filter(p => { for (let n = p.from; n <= p.to; n++) if (!known.has(n) || !allowed.has(n)) return false; return true; })
    .map(p => ({ p, at: last(p) })).sort((a, b) => a.at.localeCompare(b.at))[0]?.p;
}
const passageTitle = p => `${surahName(p.surah)}, ayat ${p.from === p.to ? p.from : `${p.from}–${p.to}`}`;
const passageButton = p => p.from === 1 && p.to === surahLength(p.surah) ? `Tadabbur ${surahName(p.surah)}` : `Tadabbur ayat ${p.from === p.to ? p.from : `${p.from}–${p.to}`}`;

// ── Layarnya ──
let tadabbur = null; // { passage, root, doneLabel, onDone, onBack, step, saved, editing, question, texts, ayahs }
// Menumpang di atas layar malam yang sudah terbuka (root)
function openTadabbur(root, passage, { doneLabel = 'Selesai', onDone = closeLayer, onBack }) {
  closeTadabbur();
  tadabbur = { root, passage, doneLabel, onDone, onBack, step: 'read', question: 0, texts: null, ayahs: null };
  localStorage.setItem(TADABBUR_SEEN, JSON.stringify({ ...readStore(TADABBUR_SEEN), [passageKey(passage)]: localDateStr() }));
  [...root.children].forEach(el => { el.inert = true; });
  const el = document.createElement('div');
  el.className = 'tadabbur';
  el.addEventListener('click', tadabburClick);
  ['input', 'change'].forEach(type => el.addEventListener(type, e => {
    e.stopPropagation();
    if (e.target.matches('textarea')) localStorage.setItem(TADABBUR_DRAFT, JSON.stringify({ key: passageKey(passage), text: e.target.value }));
  }));
  root.append(el);
  renderTadabbur();
  el.querySelector('[data-back]').focus({ preventScroll: true });
  loadTadabbur();
}
function closeTadabbur() {
  if (!tadabbur) return;
  const { root } = tadabbur;
  tadabbur = null;
  root.querySelector('.tadabbur')?.remove();
  const under = root.lastElementChild; // layar selesai, kalau dibuka dari sana
  if (under) under.inert = false;
}
// Dari detail surah di Hafalanku
function openTadabburPage(passage) {
  openNightScreen('tadabbur-session', () => { hkKeepDetail = passage.surah; });
  openTadabbur(document.getElementById('tadabbur-session'), passage, { onBack: closeLayer });
}
async function loadTadabbur() {
  const t = tadabbur, { surah } = t.passage;
  t.failed = false;
  const [texts, data] = await Promise.all([
    fetch(`./data/tadabbur/${surah}.json`).then(r => r.ok ? r.json() : null).catch(() => null),
    loadDynamicSurah(surah).catch(() => null),
  ]);
  if (tadabbur !== t) return;
  t.texts = texts;
  t.ayahs = data?.ayahs;
  t.failed = !texts || !data;
  if (t.step === 'read') renderTadabbur(true);
}

function tadabburRead() {
  const { passage, texts, ayahs, failed, saved, doneLabel } = tadabbur, { from, to } = passage, several = to > from;
  const list = Array.from({ length: to - from + 1 }, (_, i) => from + i), info = texts && list.map(n => ({ n, ...texts[n] }));
  const verses = ayahs && list.map(n => ayahs[n - 1]), long = verses && verses.reduce((sum, a) => sum + a.words.join(' ').length, 0) > 220;
  const foot = info?.map(a => a.kaki).filter(Boolean).join('\n'), notes = notesOf(passage);
  return `<div class="night-head"><button class="icon-btn" data-back aria-label="Tutup tadabbur">${icon('close')}</button><b>Tadabbur</b><small>${passageTitle(passage)}</small></div>
    <div class="ayah-paper"><i class="paper-star">${STAR_SVG}</i>${verses ? `<p lang="ar" dir="rtl"${long ? ' class="long"' : ''}>${verses.map((a, i) => ayahText(a) + (several ? ` <span class="ayah-end">${from + i}</span>` : '')).join(' ')}</p>` : ''}
      ${failed ? '<p class="paper-text" role="status">Artinya belum bisa dimuat. Cek internetmu, lalu coba lagi.</p><button class="text-btn" data-retry>Coba lagi</button>'
        : info ? `<p class="paper-text">${escapeHtml(info.map(a => a.arti).join(' '))}</p>` : '<p class="paper-text">Memuat arti…</p>'}${foot ? `<p class="paper-foot">${escapeHtml(foot)}</p>` : ''}</div>
    ${notes.map(n => `<div class="note-card" data-note-id="${n.id}"><div><small>Catatanmu${n.date === localDateStr() ? ' hari ini' : `, ${longDate(n.date)}`}</small><button class="icon-btn" data-edit="${n.id}" aria-label="Ubah catatan">${icon('edit', 18)}</button><button class="icon-btn" data-delete="${n.id}" aria-label="Hapus catatan">${icon('trash', 18)}</button></div><p>${escapeHtml(n.text)}</p></div>`).join('')}
    ${info ? `<div class="ayah-meaning"><h3>Penjelasannya</h3>${info.map(a => `<p>${several ? `<b>Ayat ${a.n}</b>` : ''}${escapeHtml(a.tafsir)}</p>`).join('')}</div><p class="ayah-source">${TADABBUR_SOURCE}</p>` : ''}
    <div class="tadabbur-foot">${saved ? `<button class="btn-primary" data-done>${doneLabel}</button>`
      : `<button class="btn-secondary" data-done>${doneLabel}</button><button class="btn-primary" data-write>${notes.length ? 'Tambah catatan' : 'Tulis catatan'}</button>`}</div>`;
}
function tadabburWrite() {
  const { passage, texts, editing, question } = tadabbur, draft = readStore(TADABBUR_DRAFT);
  const list = Array.from({ length: passage.to - passage.from + 1 }, (_, i) => passage.from + i);
  const text = editing ? editing.text : draft.key === passageKey(passage) ? draft.text : '';
  return `<div class="night-head"><button class="icon-btn" data-back aria-label="Kembali ke ayat">${icon('back')}</button><b>Catatan</b><small>${passageTitle(passage)}</small></div>
    <div class="note-form">${texts ? `<p class="note-context" tabindex="0">${escapeHtml(list.map(n => texts[n].arti).join(' '))}</p>` : ''}
      <h3 id="tadabbur-question">${TADABBUR_QUESTIONS[question]}</h3><button class="text-btn" data-question>Ganti pertanyaan</button>
      <textarea aria-labelledby="tadabbur-question" maxlength="1000" placeholder="Tulis bebas, satu kalimat juga boleh">${escapeHtml(text)}</textarea>
      <p class="note-private">Catatan ini pribadi, temanmu tidak bisa melihatnya.</p></div>
    <div class="tadabbur-foot"><button class="btn-primary" data-save>Simpan</button></div>`;
}
function renderTadabbur(keep) {
  const el = tadabbur.root.querySelector('.tadabbur'), top = keep ? el.scrollTop : 0;
  redraw(el, tadabbur.step === 'write' ? tadabburWrite() : tadabburRead());
  el.scrollTop = top;
}
function goTadabbur(step, focus) {
  tadabbur.step = step;
  renderTadabbur();
  tadabbur.root.querySelector(`.tadabbur ${focus}`)?.focus({ preventScroll: true });
}

function saveNote() {
  const area = tadabbur.root.querySelector('textarea'), text = area.value.trim(), { passage, editing } = tadabbur;
  if (!text) { area.focus(); return; }
  const data = getHafalankuData(), entry = data.find(h => h.surahNum === passage.surah);
  if (!entry) return;
  const old = editing && entry.notes?.find(n => n.id === editing.id);
  if (old) Object.assign(old, { text, edited: Date.now() });
  else (entry.notes ||= []).unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), from: passage.from, to: passage.to, date: localDateStr(), text });
  saveHafalankuData(data);
  localStorage.removeItem(TADABBUR_DRAFT);
  tadabbur.editing = null;
  tadabbur.saved = true;
  goTadabbur('read', '[data-done]');
  tadabbur.root.querySelector('.note-card').scrollIntoView({ block: 'center' });
  showToast('Catatan tersimpan');
}
async function deleteNote(id) {
  const t = tadabbur;
  if (!await showConfirm({ title: 'Hapus catatan?', message: 'Catatan ini akan dihapus dan tidak bisa dikembalikan.', confirmText: 'Hapus', cancelText: 'Batal', danger: true }) || tadabbur !== t) return;
  const data = getHafalankuData(), entry = data.find(h => h.surahNum === t.passage.surah);
  entry.notes = entry.notes.filter(n => n.id !== id);
  saveHafalankuData(data);
  t.saved = false;
  renderTadabbur(true);
  t.root.querySelector('.tadabbur [data-write]').focus({ preventScroll: true });
  showToast('Catatan dihapus');
}
function tadabburClick(e) {
  e.stopPropagation(); // tombolnya bukan milik layar di bawahnya
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  if ('back' in d) {
    if (tadabbur.step === 'write') { tadabbur.editing = null; goTadabbur('read', '[data-write], .tadabbur [data-done]'); return; }
    const { onBack } = tadabbur;
    if (onBack) onBack(); else { const { root } = tadabbur; closeTadabbur(); root.querySelector('.finish .btn-secondary')?.focus({ preventScroll: true }); }
  }
  else if ('retry' in d) { tadabbur.failed = false; renderTadabbur(true); loadTadabbur(); }
  else if ('write' in d) goTadabbur('write', 'textarea');
  else if (d.edit) { tadabbur.editing = notesOf(tadabbur.passage).find(n => n.id === d.edit); goTadabbur('write', 'textarea'); }
  else if (d.delete) deleteNote(d.delete);
  else if ('question' in d) { tadabbur.question = (tadabbur.question + 1) % TADABBUR_QUESTIONS.length; document.getElementById('tadabbur-question').textContent = TADABBUR_QUESTIONS[tadabbur.question]; }
  else if ('save' in d) saveNote();
  else if ('done' in d) tadabbur.onDone();
}

// ── Bagian di detail surah Hafalanku ──
function noteSection(h) {
  const notes = h.notes || [], next = nextPassage(h.surahNum, h.checkedAyahs);
  if (!notes.length && !next) return '';
  return `<div class="section-head"><h3>Catatan tadabbur</h3>${notes.length ? `<span>${notes.length} catatan</span>` : ''}</div>${
    notes.length ? `<div class="note-list">${[...notes].sort((a, b) => b.date.localeCompare(a.date)).map(n => `<button data-tadabbur="${n.from}-${n.to}"><span><b>${passageLabel(n)}</b><small>${shortDate(n.date)}</small></span><em>${escapeHtml(n.text)}</em></button>`).join('')}</div>`
      : '<p class="page-note">Belum ada catatan. Baca arti ayatnya, lalu tulis yang kamu rasakan.</p>'}${
    next ? `<button class="btn-secondary note-add" data-tadabbur="${next.from}-${next.to}">${passageButton(next)}</button>` : ''}`;
}
