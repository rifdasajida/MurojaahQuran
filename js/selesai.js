// ════════════════════════════════════════════════════════════
//  LAYAR SELESAI: apresiasi sesudah murojaah, setoran, dan Sambung Ayat
//  Muncul di atas layar malamnya. Halaman streak (streak.js) baru muncul setelah layar ini ditutup.
// ════════════════════════════════════════════════════════════
const SURAH_ARABIC = 'الفاتحة|البقرة|آل عمران|النساء|المائدة|الأنعام|الأعراف|الأنفال|التوبة|يونس|هود|يوسف|الرعد|إبراهيم|الحجر|النحل|الإسراء|الكهف|مريم|طه|الأنبياء|الحج|المؤمنون|النور|الفرقان|الشعراء|النمل|القصص|العنكبوت|الروم|لقمان|السجدة|الأحزاب|سبأ|فاطر|يس|الصافات|ص|الزمر|غافر|فصلت|الشورى|الزخرف|الدخان|الجاثية|الأحقاف|محمد|الفتح|الحجرات|ق|الذاريات|الطور|النجم|القمر|الرحمن|الواقعة|الحديد|المجادلة|الحشر|الممتحنة|الصف|الجمعة|المنافقون|التغابن|الطلاق|التحريم|الملك|القلم|الحاقة|المعارج|نوح|الجن|المزمل|المدثر|القيامة|الإنسان|المرسلات|النبأ|النازعات|عبس|التكوير|الانفطار|المطففين|الانشقاق|البروج|الطارق|الأعلى|الغاشية|الفجر|البلد|الشمس|الليل|الضحى|الشرح|التين|العلق|القدر|البينة|الزلزلة|العاديات|القارعة|التكاثر|العصر|الهمزة|الفيل|قريش|الماعون|الكوثر|الكافرون|النصر|المسد|الإخلاص|الفلق|الناس'.split('|');

// ── Gambar ──
const times = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('');
const PETALS = 16, DOTS_MAX = 60;
// Lingkaran shamsa. Kelopak = seluruh ayatnya dibagi 16, titik luar = satu ayat (sampai 60 ayat).
// off = nomor urut ayat yang ada catatannya; hijau = sudah hafal sebelumnya (old), emas = yang baru, redup = belum
function shamsa({ total, off = [], old = 0, now = total, inside }) {
  const petal = n => Math.round(n / total * PETALS);
  const oldEnd = petal(old), nowEnd = now === old ? oldEnd : Math.min(PETALS, Math.max(petal(now), oldEnd + 1));
  const dim = new Set(off.map(n => Math.min(PETALS - 1, Math.floor((n - .5) * PETALS / total))));
  const look = i => dim.has(i) || i >= nowEnd ? '' : i < oldEnd ? 'old' : 'lit';
  return `<div class="shamsa" aria-hidden="true"><svg viewBox="0 0 286 286"><g transform="translate(143 143)">${
    times(PETALS, i => `<path class="petal-line" transform="rotate(${i * 22.5 + 11.25})" d="M0 -78C-13 -92 -13 -108 0 -124C13 -108 13 -92 0 -78Z"/>`)}${
    times(PETALS, i => `<g transform="rotate(${i * 22.5})"><path class="petal ${look(i)}" style="--i:${old ? (i - oldEnd) * 4 : i}" d="M0 -76C-17 -90 -15 -107 0 -126C15 -107 17 -90 0 -76Z"/></g>`)}
    <circle r="72" fill="#06281B" stroke="#C99A3A" stroke-width="2.5"/><circle r="66" fill="none" stroke="#E9BC5A" stroke-dasharray="1 5" stroke-linecap="round"/>${
    total <= DOTS_MAX ? times(total, i => {
      const missed = off.includes(i + 1);
      return `<circle class="ayah-dot ${missed ? 'missed' : i < old ? 'old' : i < now ? '' : 'later'}" transform="rotate(${(i + .5) / total * 360 - 11.25})" cy="-137" r="${missed ? 4.5 : 2.6}"/>`;
    }) : ''}</g></svg><div>${inside}</div></div>`;
}
const surahInside = n => { const name = SURAH_ARABIC[n - 1]; return `<p lang="ar" class="${name.length > 7 ? 'longest' : name.length > 5 ? 'long' : ''}">${name}</p>`; };
const newInside = n => `<strong>+${n}</strong><em>ayat baru</em>`;

// Rantai nuqta: satu titik = satu soal, tersambung selama jawabannya benar. Baris kedua berbalik arah.
function nuqtaChain(results) {
  const at = results.map((_, i) => { const row = Math.floor(i / 5), x = 27 + i % 5 * 58; return [row % 2 ? 286 - x : x, 32 + row * 90]; });
  const width = results.length < 5 ? 58 * results.length - 4 : 286;
  return `<div class="nuqta" aria-hidden="true"><svg viewBox="0 0 ${width} ${results.length > 5 ? 154 : 64}" style="width:${width}px">${
    at.slice(1).map((p, i) => `<path class="link${results[i] && results[i + 1] ? ' lit' : ''}" d="M${at[i]}L${p}"/>`).join('')}${
    at.map(([x, y], i) => `<path fill="#0B412C" d="M${x} ${y - 27}l27 27-27 27-27-27z"/><g class="${results[i] ? 'lit' : ''}" style="--i:${i * 2}"><path d="M${x} ${y - 25}l25 25-25 25-25-25z"/>${results[i] ? `<path d="M${x - 8} ${y}l5.5 5.5 10-10.5"/>` : ''}</g>`).join('')}</svg></div>`;
}
// Hiasan atas: relung bertingkat
const muqarnas = `<svg class="muqarnas" viewBox="0 0 390 60" aria-hidden="true">${[2, 1, 0].map(row => times(12, i => {
  const u = 39, x = (i - 1 + row % 2 / 2) * u, y = 26 + row * 15;
  return `<path d="M${x} -1V${y - 14}C${x} ${y - 7} ${x + u * .3} ${y - 3} ${x + u / 2} ${y}C${x + u * .7} ${y - 3} ${x + u} ${y - 7} ${x + u} ${y - 14}V-1Z" fill="${['#C99A3A', '#2D7A50', '#0F5638'][row]}"/>`;
})).join('')}</svg>`;
const confettiHtml = delay => times(26, i =>
  `<i class="confetti" aria-hidden="true" style="left:${(i * 37) % 100}%;background:${['#FFD15C', '#FFF3C9', '#7FD6A6', '#E9BC5A'][i % 4]};--r:${(i % 2 ? 1 : -1) * (300 + i * 20)}deg;animation-delay:${delay + (i % 9) * .13}s"></i>`);

// ── Layarnya ──
let finishSeen = false; // halaman streak sesudahnya tidak perlu mengulang ceritanya
// "Lanjut" kalau sesudah ini masih ada halaman streak
const finishLabel = () => _celebrationPending ? 'Lanjut' : 'Selesai';
// buttons = [[tulisan, yang dijalankan], …], yang pertama jadi tombol utama. onNote = catatannya bisa ditekan.
function showFinish(root, { art, kicker = '', title, note = '', extra = '', buttons, onNote, ask, party = false, quiet = false }) {
  hideFinish(root);
  [...root.children].forEach(el => { el.inert = true; });
  const el = document.createElement('div');
  el.className = 'finish';
  el.innerHTML = `${muqarnas}<div class="finish-body">${art}<div role="status"><h2>${kicker ? `<small>${kicker}</small>` : ''}${title}</h2>${
    onNote ? `<button class="finish-note" data-note>${note}${icon('next', 15)}</button>` : note ? `<p class="finish-note">${note}</p>` : ''}${extra ? `<p class="finish-extra">${extra}</p>` : ''}</div>${ask ? `<button class="finish-ask" data-ask>${icon('ear', 20)}Minta teman menyimak</button>` : ''}</div>
    <div class="finish-actions">${buttons.map(([label], i) => `<button class="${i ? 'btn-secondary' : 'btn-primary'}" data-do="${i}">${label}</button>`).join('')}</div>${party ? confettiHtml(1.2) : ''}`;
  el.addEventListener('click', e => {
    const button = e.target.closest('button');
    e.stopPropagation(); // tombolnya bukan milik layar di bawahnya
    if (!button) return;
    if ('note' in button.dataset) onNote(); else if ('ask' in button.dataset) ask(); else buttons[button.dataset.do][1]();
  });
  root.append(el);
  finishSeen = true;
  if (!quiet) playFinishSound(party);
  el.querySelector('.btn-primary').focus({ preventScroll: true });
}
function hideFinish(root) {
  root.querySelector('.finish')?.remove();
  [...root.children].forEach(el => { el.inert = false; });
}
// "10, 15, 21": lebih dari 6 ayat diringkas
const ayahNotes = list => list.length < 7 ? list.join(', ') : `${list.slice(0, 5).join(', ')} dan ${list.length - 5} lainnya`;
const nameNoBreak = n => surahName(n).replace(/-/g, '\u2011').replace(/ /g, '\u00A0');

// ── Sesudah murojaah ──
function murojaahFinish() {
  const { read, wrong, skipped, end } = readingResult(), { surah, start, ayahs } = murojaah, root = document.getElementById('murojaah-session');
  if (!read.length) return; // semua ayat dilewati: cukup ringkasan biasa
  const list = ayahs.slice(start), reached = ayahs.slice(start, end), ranges = ayahRanges(reached); // berhenti di tengah: hanya sampai ayat terakhir yang dibaca
  const range = reached.length === surahLength(surah) || ranges.split(',').length > 2 ? `${reached.length} ayat` : `Ayat ${ranges.replace('–', ' sampai ')}`;
  const missed = skipped.length ? `Ayat ${ayahNotes(skipped)} dilewati` : '';
  const backTo = selector => { hideFinish(root); root.querySelector('#murojaah-foot ' + selector).focus({ preventScroll: true }); };
  const seeNotes = () => {
    backTo(murojaah.done ? '.btn-primary' : '[data-mic]');
    showAyah(wrong[0]);
    root.querySelector('.w.wrong')?.scrollIntoView({ block: 'center' });
  };
  const mine = memorizedEntry(surah), next = mine && reviewTurn().find(h => h.surahNum !== surah && !reviewedToday(h));
  // Ayat yang baru dibaca dan belum tercatat: ditawarkan masuk Hafalanku
  const extra = [...new Set([...murojaah.before, ...read])].filter(n => !mine?.checkedAyahs.includes(n)).sort((a, b) => a - b);
  let offered = !extra.length;
  const offer = after => { offered = true; openKeepSheet({ surah, ayahs: extra, weak: wrong.filter(n => extra.includes(n)) }, after); };
  const leave = () => offered ? closeLayer() : offer(closeLayer);
  if (extra.length) setTimeout(() => { if (!offered && root.querySelector('.finish') === screen && !document.querySelector('.pick-sheet.open')) offer(); }, 1700);
  showFinish(root, {
    art: shamsa({ total: list.length, now: reached.length, off: [...new Set([...wrong, ...skipped])].map(n => list.indexOf(n) + 1), inside: surahInside(surah) }),
    kicker: 'Alhamdulillah', title: mine ? `Hafalan ${nameNoBreak(surah)}<br>makin kuat` : `Murojaah ${nameNoBreak(surah)}<br>selesai`,
    note: wrong.length ? `Catatan di ayat ${ayahNotes(wrong)}` : missed || `${range}, lancar semua`,
    extra: wrong.length ? missed : '',
    onNote: wrong.length ? seeNotes : null,
    buttons: wrong.length
      ? [[`Ulangi ayat ${wrong[0]}`, () => { hideFinish(root); repeatAyah(murojaah.ayahs.indexOf(wrong[0])); }], ['Selesai dulu', leave]]
      : end < ayahs.length ? [['Selesai', leave], [`Lanjut ayat ${ayahs[end]}`, () => backTo('[data-mic]')]]
      : next ? [[`Lanjut ${surahName(next.surahNum)}`, () => offered ? reviewNext(next.surahNum) : offer(() => reviewNext(next.surahNum))], ['Selesai dulu', leave]]
      : [[finishLabel(), leave]],
  });
  const screen = root.querySelector('.finish');
}
// ── Sesudah setoran ──
// "26 November", tahunnya hanya disebut kalau bukan tahun ini
const longDate = day => new Date(day + 'T00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', ...(day.slice(0, 4) !== localDateStr().slice(0, 4) && { year: 'numeric' }) });
// before = jumlah ayat yang sudah hafal sebelum disimpan, extra = keterangan rekamannya
function setoranFinish({ surah, from, to, before, extra }) {
  const h = hafalanEntry(surah), total = surahLength(surah), now = h.checkedAyahs.length, added = now - before, done = isComplete(h);
  const first = h.recordings.map(r => (r.date || '').slice(0, 10)).filter(Boolean).sort()[0];
  const range = from === to ? from : `${from} sampai ${to}`;
  const since = first && first < localDateStr() ? `, dari ${longDate(first)} sampai hari ini` : '';
  const buttons = done ? [[finishLabel(), closeLayer]] : [[`Lanjut ayat ${firstUnlearned(surah)}`, () => learnAgain(surah)], ['Selesai dulu', closeLayer]];
  showFinish(learnRoot, {
    art: added && !done ? shamsa({ total, old: before, now, inside: newInside(added) }) : shamsa({ total, now, inside: surahInside(surah) }),
    ...(!added ? { kicker: 'Alhamdulillah', title: `Hafalan ${nameNoBreak(surah)}<br>makin kuat`, note: `Ayat ${range} sudah disetor lagi` }
      : done ? { title: `Masyaa Allah, kamu hafal surah ${nameNoBreak(surah)}`, note: `${total} ayat${since}`, party: true }
      : { title: `${added} ayat masuk hafalanmu`, note: total - now > 20 ? `${now} ayat ${surahName(surah)} sudah kamu hafal` : `${surahName(surah)} tinggal ${total - now} ayat lagi` }),
    extra, buttons,
    ask: finishReview(surah, h.recordings.at(-1), buttons), // simak.js
  });
}

// ── Sesudah Sambung Ayat ──
const LINK_BEST = 'murajaah_sambung_terpanjang';
function sambungFinish() {
  const { results } = sambung, linked = results.filter(r => r.ok).length, missed = new Map();
  results.filter(r => !r.ok).forEach(r => missed.set(r.surah, (missed.get(r.surah) || 0) + 1));
  const [weakest, misses] = [...missed].sort((a, b) => b[1] - a[1])[0] || [];
  let run = 0, longest = 0;
  results.forEach(r => { run = r.ok ? run + 1 : 0; longest = Math.max(longest, run); });
  const best = +localStorage.getItem(LINK_BEST) || 0;
  if (longest > best) localStorage.setItem(LINK_BEST, longest);
  const listen = misses > 1 && linked < results.length * .7;
  showFinish(document.getElementById('sambung-quiz'), {
    art: nuqtaChain(results.map(r => r.ok)),
    title: !linked ? 'Yuk, sambung lagi' : linked === results.length ? `${linked} ayat tersambung semua` : `${linked} dari ${results.length} ayat tersambung`,
    note: listen ? `Paling sering lepas di ${surahName(weakest)}` : longest > 1 ? `${longest} berturut-turut${best && longest > best ? ', terpanjangmu sejauh ini' : ''}` : '',
    buttons: [listen ? [`Dengar ${surahName(weakest)}`, () => { navTo('audio'); setAudioSurah(weakest); }] : ['Main lagi', newSambungRound], ['Selesai dulu', closeLayer]],
  });
}
