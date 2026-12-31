// ════════════════════════════════════════════════════════════
//  LINGKARAN TEMAN: streak bareng 2 sampai 10 orang
//  Kartu di Beranda, tab Teman di detail streak, undangan, jeda, dan keluar.
//  Aturan streaknya dihitung di server: supabase/lingkaran-teman.sql
// ════════════════════════════════════════════════════════════
const CIRCLE_MAX = 10;
const CIRCLE_ERRORS = {
  CODE_INVALID: 'Kode tidak ditemukan atau sudah tidak berlaku. Minta kode baru ke temanmu',
  CIRCLE_FULL: 'Lingkarannya sudah penuh, paling banyak 10 orang',
  ALREADY_IN_CIRCLE: 'Kamu sudah ada di sebuah lingkaran. Keluar dulu untuk pindah',
  NAME_INVALID: 'Isi namanya dulu',
  NOT_ALLOWED: 'Hanya pengurus lingkaran yang bisa mengeluarkan anggota',
  DATE_INVALID: 'Cek tanggal di HP kamu, sepertinya tidak sesuai',
};

let _circle = null;             // isi circle_state; null = belum punya lingkaran
let _circleStatus = 'loading';  // loading | guest | ready | error | off (fungsi server belum terpasang)
let _circleLoadedAt = 0;
let _circleRequest = 0;         // jawaban lama tidak boleh menimpa yang baru
let _circleTab = false;         // detail streak sedang menampilkan tab Teman

// ── Server ──
async function callCircle(name, args = {}) {
  const { data, error } = await sbClient.rpc(name, args);
  if (error) throw error;
  return data;
}
// Untuk aksi yang membalas keadaan lingkaran terbaru. Return true kalau berhasil.
async function changeCircle(name, args = {}) {
  const request = ++_circleRequest;
  try {
    const data = await callCircle(name, { ...args, p_today: localDateStr() });
    if (request === _circleRequest) setCircle(data);
    return true;
  } catch (e) {
    console.warn(name + ' gagal:', e);
    reportProblem('Lingkaran gagal', e, name);
    showToast(CIRCLE_ERRORS[e.message] || 'Belum berhasil. Cek koneksi, lalu coba lagi', 3500);
    return false;
  }
}
function setCircle(data) {
  _circle = data;
  _circleStatus = 'ready';
  _circleLoadedAt = Date.now();
  drawCircle();
}
function drawCircle() {
  renderCircleCard();
  renderMessageCard(); // pesan.js
  if (_circleTab && document.getElementById('streak-detail').classList.contains('open')) renderCircleTab();
  drawCircleNote();
}

// Dipanggil setelah login, setelah streak pribadi bertambah, dan saat aplikasi dibuka lagi
async function loadCircle() {
  if (!sbClient || !currentUser || _circleStatus === 'off') return;
  const request = ++_circleRequest;
  try {
    const today = localDateStr();
    let data = await callCircle('circle_state', { p_today: today });
    // Hari yang belum sampai ke server, misalnya karena tadi offline
    const active = getActivityDates();
    const unsent = data ? [shiftDate(today, -1), today].filter(d => active.includes(d) && d >= data.joined_on && !data.my_days.includes(d)) : [];
    if (unsent.length) data = await callCircle('circle_checkin', { p_days: unsent, p_today: today });
    if (request === _circleRequest && currentUser) {
      setCircle(data);
      openFromNotification(); // pengingat.js
      loadNudges();
      loadReviews(); // simak.js
    }
  } catch (e) {
    console.warn('Lingkaran gagal dimuat:', e);
    reportProblem('Lingkaran gagal', e, 'dimuat');
    if (request !== _circleRequest) return;
    if (e.code === 'PGRST202') _circleStatus = 'off';
    else if (!_circle) _circleStatus = 'error';
    drawCircle();
  }
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Date.now() - _circleLoadedAt > 60000) loadCircle();
});
window.addEventListener('online', loadCircle);

// ── Potongan tampilan ──
const smallLantern = lit => lanternSvg(lit).replace('viewBox="0 0 170 214"', 'viewBox="28 38 114 172"');
const circleName = m => m.me ? 'Kamu' : escapeHtml(m.name);
const circleMe = () => _circle.members.find(m => m.me);
const isCircleHost = () => _circle.members[0].me;
const memberStatus = m => m.paused ? 'Sedang jeda' : m.read ? 'Sudah murojaah' : 'Belum murojaah';
// Kamu selalu di depan
const circleOrder = () => [..._circle.members].sort((a, b) => b.me - a.me);

// Lentera digantung di tali yang melengkung
const ropeDrop = (i, n) => { const x = (i + .5) / n; return Math.round(2 + 88 * x * (1 - x)); };
const rope = items => `<div class="rope"><svg viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden="true"><path d="M-2 2Q50 46 102 2" fill="none" stroke="#C99A3A" stroke-width="3" vector-effect="non-scaling-stroke"/></svg>${items.join('')}</div>`;
const hanging = (m, i, n) => `<div class="hanging${m.paused ? ' paused' : m.read ? ' on' : ''}" style="margin-top:${ropeDrop(i, n)}px">${lanternSvg(m.read && !m.paused)}<span>${circleName(m)}<i class="sr-only">, ${memberStatus(m)}</i></span></div>`;
const hangingSlot = (i, n, action) => `<button class="hanging slot" style="margin-top:${ropeDrop(i, n)}px" data-circle="${action}" aria-label="Ajak teman"><i>${icon('plus')}</i><span>Ajak</span></button>`;
function circleRope(members, oneRow = false) {
  const row = list => rope(list.map((m, i) => hanging(m, i, list.length)));
  if (members.length < 6 || oneRow) return row(members);
  const half = Math.ceil(members.length / 2);
  return `<div class="two-ropes">${row(members.slice(0, half))}${row(members.slice(half))}</div>`;
}

// Jeda sedang menyala. Kalau hari ini sudah murojaah, me.paused baru true besok
const pauseOn = () => _circle.pause_on ?? circleMe().paused;

function circleProgress() {
  const counted = _circle.members.filter(m => !m.paused);
  return { done: counted.filter(m => m.read).length, total: counted.length, todayDone: _circle.days.includes(localDateStr()) };
}
function circleMessage() {
  const { done, total, todayDone } = circleProgress();
  const me = circleMe(), left = _circle.missing;
  if (!total) return 'Semua sedang jeda, jadi streak kalian aman.';
  if (done === total && todayDone) return 'Semua sudah murojaah hari ini.';
  if (todayDone) return 'Hari ini sudah tercatat untuk semua.';
  if (!me.paused && !me.read && left === 1) return 'Kalau kamu murojaah, hari ini langsung tercatat.';
  return left ? `${left} orang lagi supaya hari ini tercatat.` : '';
}
// Berapa anggota yang boleh terlewat dalam sehari. Sama dengan private.missing_reads di server
const maySkip = total => total <= 2 ? 0 : total <= 5 ? 1 : 2;
function circleRule(total) {
  if (!total) return '';
  const skip = maySkip(total);
  return `<div class="circle-rule"><div aria-hidden="true">${Array.from({ length: total }, (_, i) => smallLantern(i < total - skip)).join('')}</div>
    <span><b>${skip ? `Boleh terlewat ${skip} orang` : 'Semua perlu murojaah'}</b><small>Yang jeda tidak dihitung</small></span></div>`;
}
const circlePrivacy = `<p class="circle-privacy">${icon('info', 16)}<span>Surah dan rekamanmu tidak terlihat teman, kecuali yang kamu kirim untuk disimak</span></p>`;
// Dua api berdampingan, bentuknya sama dengan api di lentera
const twoFlames = `<svg aria-hidden="true" viewBox="0 0 68 84">${[['45 70) rotate(8) scale(1.05', '#FFC83D'], ['25 76) rotate(-6) scale(1.25', '#FF9600']].map(([place, color]) =>
  `<g transform="translate(${place}) translate(-85 -172)"><path d="${FLAME_OUTER}" fill="${color}" stroke="#fff" stroke-width="7" paint-order="stroke"/><path d="${FLAME_INNER}" fill="#FFF3C9"/></g>`).join('')}</svg>`;
const circleHow = () => `<section><ul class="circle-how">${[
  [smallLantern(true), 'Murojaah minimal 1 ayat', 'Lenteramu menyala untuk hari itu'],
  [twoFlames, 'Jaga murojaah bareng', 'Saling jaga dalam istiqomah menjaga hafalan'],
  [smallLantern(false), 'Berhalangan? Pakai jeda', 'Haid, sakit, atau safar tidak memutus streak'],
].map(([mark, title, text]) => `<li>${mark}<span><b>${title}</b><small>${text}</small></span></li>`).join('')}</ul></section>`;

// ── Beranda ──
// Dua orang membaca satu mushaf
const friendsMark = `<svg aria-hidden="true" viewBox="0 0 52 52">${[[16.5, '#FFD15C'], [35.5, '#9ADDB9']].map(([x, color]) =>
  `<g fill="${color}"><circle cx="${x}" cy="14.500" r="6"/><path d="M${x - 10.5} 36c0-9 4-13 10.500-13s10.500 4 10.500 13z"/></g>`).join('')}
  <path d="M26 44c-4-2.800-9-3.500-14.500-3V29c5.500-.5 10.500.2 14.500 3 4-2.800 9-3.500 14.500-3v12c-5.500-.5-10.500.2-14.500 3z" fill="#FFF8E3" stroke="#0C4A31" stroke-width="2.200" stroke-linejoin="round"/><path d="M26 32.500V43" stroke="#C99A3A" stroke-width="1.600"/></svg>`;
function renderCircleCard() {
  const el = document.getElementById('circle-card');
  el.hidden = _circleStatus !== 'guest' && _circleStatus !== 'ready';
  if (el.hidden) return;
  const alone = _circle?.members.length === 1;
  const active = _circle && !alone;
  const { done, total } = active ? circleProgress() : {};
  const title = active ? escapeHtml(_circle.name) : alone ? 'Menunggu teman bergabung' : 'Murojaah bareng teman';
  const note = active ? `${_circle.streak} hari streak bersama. ${!total ? 'Semua sedang jeda' : done ? `${done} orang sudah murojaah` : 'Belum ada yang murojaah'}`
    : alone ? 'Kirim undangannya lagi kalau perlu' : 'Saling jaga supaya tetap istiqomah';
  el.className = 'circle-card' + (active ? ' active' : '') + (active && _circle.members.length > 5 ? ' many' : '');
  el.innerHTML = `<button onclick="openCircle()">${active ? '' : `<i class="circle-mark">${friendsMark}</i>`}<span><b>${title}</b><small>${note}</small></span>${strokeIcon(ICON_NEXT, 16)}</button>${active ? circleRope(circleOrder(), true) : ''}`;
}

// ── Tab Teman di detail streak ──
const streakTabs = circle => _circleStatus === 'off' ? '' : `<div class="streak-tabs"><div role="tablist" aria-label="Jenis streak">${[['Kamu', false, 'openStreakDetail()'], ['Teman', true, 'openCircle()']].map(([label, on, action]) =>
  `<button role="tab" aria-selected="${on === circle}" onclick="${action}">${label}</button>`).join('')}</div></div>`;

function openCircle() {
  _circleTab = true;
  const el = document.getElementById('streak-detail');
  renderCircleTab();
  openStreakScreen(el);
  el.scrollTop = 0;
  updateDetailHeader();
  el.focus({ preventScroll: true });
  if (Date.now() - _circleLoadedAt > 15000) loadCircle();
}

function circleTabParts() {
  const button = (action, label, style = 'primary') => `<button class="btn-${style}" data-circle="${action}">${label}</button>`;
  const buttons = (...list) => `<div class="circle-buttons">${list.join('')}</div>`;
  const bottomButtons = (...list) => `<div class="circle-buttons at-bottom">${list.join('')}</div>`; // selalu terlihat di bawah layar
  if (currentUser && _circleStatus !== 'ready') {
    return _circleStatus === 'loading'
      ? ['Streak bareng', '<h2>Memuat lingkaranmu…</h2>', '']
      : ['Streak bareng', '<h2>Belum bisa dimuat</h2><p>Cek koneksi kamu, lalu coba lagi.</p>', buttons(button('reload', 'Coba lagi'))];
  }
  if (!_circle) {
    const you = hanging({ me: true, read: isActiveToday() }, 0, 4);
    const action = currentUser ? 'create' : 'login';
    return ['Streak bareng',
      rope([you, ...[1, 2, 3].map(i => hangingSlot(i, 4, action))]) + '<h2>Nyalakan lentera bareng teman</h2><p>Buat lingkaran kecil, lalu saling jaga murojaah tiap hari.</p>',
      circleHow() + circlePrivacy + (currentUser ? bottomButtons(button('create', 'Buat lingkaran'), button('code', 'Punya kode undangan', 'secondary')) : bottomButtons(button('login', 'Masuk untuk mengajak teman')))];
  }
  const name = escapeHtml(_circle.name);
  const manage = button('manage', 'Atur lingkaran', 'secondary');
  if (_circle.members.length === 1) {
    return [name,
      rope([hanging(circleMe(), 0, 4), ...[1, 2, 3].map(i => hangingSlot(i, 4, 'invite'))]) + '<h2>Menunggu teman bergabung</h2><p>Streak bareng mulai dihitung setelah teman pertama masuk.</p>',
      circleHow() + circlePrivacy + bottomButtons(button('invite', 'Ajak teman'), manage)];
  }
  const { done, total, todayDone } = circleProgress();
  const me = circleMe(), { streak, longest } = _circle;
  const people = circleOrder().filter(m => !m.me).map(m =>
    `<div><span class="circle-avatar${m.paused ? ' paused' : m.read ? ' on' : ''}" aria-hidden="true">${escapeHtml([...m.name][0].toUpperCase())}</span><span><b>${escapeHtml(m.name)}</b><small>${memberStatus(m)}</small></span>${nudgeButton(m)}</div>`).join('');
  return [name,
    `${circleRope(circleOrder())}<div class="circle-streak"><b>${streak}</b><div><strong>hari streak bareng</strong><p>${total && done < total ? `${done} dari ${total} sudah murojaah. ` : ''}${circleMessage()}</p></div></div>`,
    `${me.paused ? `<section><h3>Kamu sedang jeda</h3><p>Streak bareng tetap aman sampai kamu kembali.</p>${button('resume', 'Lanjut lagi')}</section>`
      : pauseOn() ? `<section><h3>Jeda berlaku besok</h3><p>Murojaahmu hari ini tetap dihitung.</p>${button('resume', 'Batalkan jeda', 'secondary')}</section>`
      : me.read ? '' : buttons(button('start', 'Nyalakan lenteramu'))}
    ${!streak && longest && !todayDone ? `<section><h3>Kemarin terlewat, tidak apa-apa</h3><p>Streak bareng mulai lagi hari ini. Yang terpanjang tetap tersimpan: ${longest} hari.</p></section>` : ''}
    ${messageSection()}${reviewList()}<section class="circle-people"><h3>Anggota</h3>${people}</section>${pushOffer()}
    <section><div class="detail-target"><h3>Minggu ini</h3><small>Hari yang tercatat bareng</small></div>${weekRow(_circle.days, 'tercatat bareng')}${circleRule(total)}</section>
    ${buttons(_circle.members.length < CIRCLE_MAX ? button('invite', 'Ajak teman lain', 'secondary') : '', manage)}`];
}
function renderCircleTab() {
  const el = document.getElementById('streak-detail');
  const scroll = el.scrollTop, cards = el.querySelector('.nudge-cards')?.scrollLeft;
  const [title, hero, sheet] = circleTabParts();
  const short = _circle?.members.length > 1 ? `${_circle.streak} hari streak bareng` : title;
  redraw(el, `<div class="detail-head"><button data-back onclick="closeStreakScreens()" aria-label="Kembali">${strokeIcon(ICON_BACK)}</button><span class="detail-title">${title}</span><span class="detail-title-short" aria-hidden="true">${short}</span></div>
    ${streakTabs(true)}<div class="detail-hero circle-hero">${hero}</div><div class="detail-sheet">${sheet}</div>`);
  el.scrollTop = scroll;
  if (cards) el.querySelector('.nudge-cards')?.scrollTo(cards, 0);
}

// Kartu streak bareng di halaman streak. Kamu dianggap sudah membaca, walau jawaban server belum datang.
function drawCircleNote() {
  const screen = document.getElementById('streak-done'), el = screen.querySelector('[data-circle-note]');
  if (!el) return;
  const show = _circle?.members.length > 1 && !circleMe().paused;
  el.hidden = !show;
  screen.classList.toggle('with-circle', !!show);
  if (!show) return;
  const mine = circleMe().read, members = circleOrder().map(m => m.me ? { ...m, read: true } : m);
  const counted = members.filter(m => !m.paused), done = counted.filter(m => m.read).length, total = counted.length;
  const left = Math.max(0, (_circle.missing || 0) - (mine ? 0 : 1)), recorded = circleProgress().todayDone;
  const streak = _circle.streak + (!recorded && !left ? 1 : 0);
  const thanks = !left && done === total - maySkip(total); // tanpa bacaanmu, hari ini belum tercatat
  const message = thanks ? `Jadi ${streak} hari berkat bacaanmu`
    : !left ? (done === total ? 'Semua sudah murojaah hari ini' : 'Streak bareng hari ini sudah aman')
    : (streak ? done === 1 ? 'Kamu yang pertama<br>' : '' : _circle.longest ? 'Kemarin terlewat, yuk mulai lagi<br>' : '')
      + `${left} orang lagi ${streak ? `supaya jadi ${streak + 1} hari` : 'untuk hari pertama'}`;
  const counting = thanks && !('counted' in screen.dataset);
  const html = `<span class="done-circle-head"><b>${counting ? streak - 1 : streak}</b><span><strong>hari streak bareng</strong><small>${escapeHtml(_circle.name)}</small></span>${strokeIcon(ICON_NEXT, 18)}</span>
    <span class="done-circle-row${members.length > 5 ? ' many' : ''}">${members.map(m => `<span class="${m.paused ? 'paused' : m.read ? 'on' : ''}">${smallLantern(m.read && !m.paused)}<i>${m.paused ? 'Jeda' : circleName(m)}</i></span>`).join('')}</span>
    <span class="done-circle-note">${message}</span>`;
  if (el.dataset.html === html) return; // jangan mengulang gerakannya
  el.dataset.html = html;
  el.innerHTML = html;
}

// ── Lembar: buat, kode, ajak, atur ──
const circleField = (id, label, value, max, extra = '') => `<label class="group-title" for="${id}">${label}</label><input class="search-box" id="${id}" maxlength="${max}" autocomplete="off" value="${escapeHtml(value)}" ${extra}>`;
const myFirstName = () => accountName().trim().split(/\s+/)[0].slice(0, 20);
const fieldValue = id => document.getElementById(id).value.trim();
// Kosong = fokus ke isiannya dan jangan lanjut
function needField(id, message) {
  if (fieldValue(id)) return true;
  showToast(message);
  document.getElementById(id).focus();
  return false;
}
async function whileBusy(button, work) {
  button.disabled = true;
  try { return await work(); } finally { button.disabled = false; }
}

function openCreateSheet() {
  openPickSheet({
    title: 'Buat lingkaran', note: `Untuk teman dekat, paling banyak ${CIRCLE_MAX} orang.`,
    body: `${circleField('circle-name', 'Nama lingkaran', '', 24, 'placeholder="Contoh: Halaqah Subuh"')}
      ${circleField('circle-my-name', 'Namamu di lingkaran', myFirstName(), 20)}`,
    footer: '<button class="btn-primary" data-create>Lanjut ajak teman</button>',
    onClick: async (d, button) => {
      if (!needField('circle-name', 'Isi nama lingkaran dulu') || !needField('circle-my-name', 'Isi namamu dulu')) return;
      if (await whileBusy(button, () => changeCircle('circle_create', { p_name: fieldValue('circle-name'), p_member_name: fieldValue('circle-my-name') }))) {
        openInviteSheet();
        loadCircle(); // kirim status hari ini
      }
    },
  });
  document.getElementById('circle-name').focus({ preventScroll: true });
}

function openCodeSheet() {
  openPickSheet({
    title: 'Masukkan kode', note: 'Minta kodenya ke teman yang mengajakmu.',
    body: circleField('circle-code', 'Kode undangan', '', 6, 'autocapitalize="characters" spellcheck="false"'),
    footer: '<button class="btn-primary" data-check>Lihat undangan</button>',
    onClick: async (d, button) => {
      if (!needField('circle-code', 'Isi kodenya dulu')) return;
      const code = fieldValue('circle-code').toUpperCase();
      if (await whileBusy(button, () => openInvitation(code))) closePickSheet();
    },
  });
  document.getElementById('circle-code').focus({ preventScroll: true });
}

const inviteLink = code => `${location.origin}/?gabung=${code}`;
const inviteText = code => `Yuk murojaah bareng di lingkaran "${_circle.name}". Gabung lewat ${inviteLink(code)} atau pakai kode ${code}`;
async function openInviteSheet() {
  if (!_circle.code && !await changeCircle('circle_new_code')) return;
  const { code, code_expires_at } = _circle;
  const until = new Date(code_expires_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'long' });
  openPickSheet({
    title: 'Ajak teman', note: 'Teman bisa bergabung lewat tautan atau kode.',
    body: `<div class="invite-card"><div aria-hidden="true">${rope([{ me: true, read: true }, { name: 'Teman' }, { name: 'Teman' }].map((m, i) => hanging(m, i, 3)))}</div>
      <p>Yuk murojaah bareng di <b>${escapeHtml(_circle.name)}</b></p><strong>${code}</strong><small>Berlaku sampai ${until}</small></div>`,
    footer: `<a class="btn-primary" href="https://wa.me/?text=${encodeURIComponent(inviteText(code))}" target="_blank" rel="noopener">Kirim lewat WhatsApp</a><button class="btn-secondary" data-copy>Salin undangan</button>`,
    onClick: async () => {
      try { await navigator.clipboard.writeText(inviteText(code)); showToast('Undangan disalin'); }
      catch (e) { showToast(`Belum bisa disalin. Kirim kodenya saja: ${code}`, 4000); }
    },
  });
}

function openManageSheet() {
  const me = circleMe();
  openPickSheet({
    title: 'Atur lingkaran', note: escapeHtml(_circle.name),
    body: `<button class="switch-row" role="switch" aria-checked="${pauseOn()}" data-pause><span><b>Jeda dulu</b><small>Untuk haid, sakit, atau safar. Kalau hari ini sudah murojaah, jeda berlaku besok. Teman hanya melihat "Sedang jeda", tanpa alasannya. Streak pribadimu tetap berjalan seperti biasa.</small></span><i aria-hidden="true"></i></button>
      ${allowNudgeRow()}
      ${isCircleHost() && _circle.members.length > 1 ? `<button class="pick-row" data-people><span><b>Keluarkan anggota</b><small>Kode undangan ikut diganti</small></span>${icon('next', 18)}</button>` : ''}
      <button class="text-btn danger wide" data-leave>Keluar dari lingkaran</button>`,
    onClick: async (d, button) => {
      if ('pause' in d) {
        const on = !pauseOn();
        if (await whileBusy(button, () => changeCircle('circle_pause', { p_on: on }))) {
          closePickSheet();
          showToast(on ? (circleMe().paused ? 'Kamu sedang jeda. Streak bareng tetap aman' : 'Jeda berlaku besok. Hari ini tetap dihitung') : 'Alhamdulillah, lanjut lagi');
        }
      } else if ('allow' in d) await whileBusy(button, toggleAllowNudge);
      else if (d.push === 'install') openInstallSheet();
      else if ('push' in d) {
        await whileBusy(button, turnOnPush);
        closePickSheet();
      }
      else if ('people' in d) openRemoveSheet();
      else openLeaveSheet();
    },
  });
}
const confirmSheet = ({ title, note, yes, onYes }) => openPickSheet({
  title, note, body: '',
  footer: `<button class="btn-primary btn-delete" data-yes>${yes}</button><button class="btn-secondary" data-no>Batal</button>`,
  onClick: (d, button) => 'yes' in d ? whileBusy(button, onYes) : closePickSheet(),
});
function openLeaveSheet() {
  const last = _circle.members.length === 1;
  confirmSheet({
    title: 'Keluar dari lingkaran?', yes: 'Keluar',
    note: last ? 'Kamu anggota terakhir, jadi lingkaran ini ikut terhapus.' : 'Catatanmu di lingkaran ini dihapus. Streak pribadimu tetap aman.',
    onYes: async () => {
      if (!await changeCircle('circle_leave')) return;
      closePickSheet();
      showToast('Kamu sudah keluar dari lingkaran');
    },
  });
}
function openRemoveSheet() {
  openPickSheet({
    title: 'Keluarkan anggota', note: 'Pilih yang mau dikeluarkan.',
    body: _circle.members.filter(m => !m.me).map(m => `<button class="pick-row" data-member="${m.id}"><span><b>${escapeHtml(m.name)}</b><small>${memberStatus(m)}</small></span>${icon('next', 18)}</button>`).join(''),
    onClick: d => {
      const member = _circle.members.find(m => m.id === d.member);
      confirmSheet({
        title: 'Keluarkan anggota ini?', yes: 'Keluarkan',
        note: `${escapeHtml(member.name)} tidak lagi melihat lingkaran ini, dan kode undangan lama tidak berlaku.`,
        onYes: async () => {
          if (!await changeCircle('circle_remove', { p_member: member.id })) return;
          closePickSheet();
          showToast(`${member.name} sudah dikeluarkan`);
        },
      });
    },
  });
}

// ── Undangan dari tautan (?gabung=KODE) atau kode ──
// Disimpan di sessionStorage supaya tetap ada setelah login Google
const INVITE_KEY = 'murajaah_undangan';
(() => {
  const params = new URLSearchParams(location.search);
  const code = params.get('gabung');
  if (!code) return;
  if (/^[A-Za-z0-9]{6}$/.test(code)) sessionStorage.setItem(INVITE_KEY, code.toUpperCase());
  params.delete('gabung');
  history.replaceState(history.state, '', location.pathname + (params.size ? '?' + params : '') + location.hash);
})();

// Dipanggil setelah status login diketahui
async function showPendingInvitation() {
  if (!currentUser) { _circleStatus = 'guest'; renderCircleCard(); }
  const code = sessionStorage.getItem(INVITE_KEY);
  if (!code || _circleStatus === 'off') return;
  if (currentUser) { if (_circleStatus === 'ready') await openInvitation(code); return; }
  drawInvitation('Kamu diajak murojaah bareng', '', '<button class="btn-primary" data-login>Masuk untuk bergabung</button>');
}
// Return true kalau layar undangannya muncul
async function openInvitation(code) {
  if (_circle) {
    sessionStorage.removeItem(INVITE_KEY);
    showToast(_circle.code === code ? 'Kamu sudah ada di lingkaran ini' : CIRCLE_ERRORS.ALREADY_IN_CIRCLE, 3500);
    return false;
  }
  let invite;
  try { invite = await callCircle('circle_preview', { p_code: code }); } catch (e) {
    if (e.message === 'CODE_INVALID') sessionStorage.removeItem(INVITE_KEY);
    showToast(CIRCLE_ERRORS[e.message] || 'Undangan belum bisa dibuka. Cek koneksi, lalu coba lagi', 3500);
    return false;
  }
  if (invite.count >= CIRCLE_MAX) {
    sessionStorage.removeItem(INVITE_KEY);
    showToast(CIRCLE_ERRORS.CIRCLE_FULL, 3500);
    return false;
  }
  sessionStorage.setItem(INVITE_KEY, code);
  drawInvitation(`${escapeHtml(invite.host)} mengajakmu ke ${escapeHtml(invite.name)}`,
    `<label for="invite-my-name">Namamu di lingkaran</label><input id="invite-my-name" maxlength="20" autocomplete="off" value="${escapeHtml(myFirstName())}">`,
    '<button class="btn-primary" data-join>Gabung</button>', invite);
  return true;
}
function drawInvitation(title, field, button, invite) {
  const el = document.getElementById('circle-invite');
  const people = [{ name: invite?.host || 'Teman', read: true }, ...(invite?.count > 1 ? [{ name: invite.count === 2 ? '1 teman' : `${invite.count - 1} teman`, read: true }] : []), { me: true }];
  el.innerHTML = `<div class="invite-body"><div aria-hidden="true">${rope(people.map((m, i) => hanging(m, i, people.length)))}</div><h2>${title}</h2>
    <p>Murojaah di tempat masing-masing, lentera menyala bareng.</p>${field}
    <ul><li><b>Yang terlihat teman</b>Namamu, sudah murojaah atau belum hari ini, dan sedang jeda atau tidak</li><li><b>Yang tetap milikmu</b>Surah, rekaman, dan hasil cek, kecuali rekaman yang kamu kirim untuk disimak</li></ul></div>
    <div class="done-actions">${button}<button class="btn-secondary" data-later>Nanti dulu</button></div>`;
  openStreakScreen(el);
  el.scrollTop = 0;
  el.querySelector('.btn-primary').focus({ preventScroll: true });
}
document.getElementById('circle-invite').addEventListener('click', async e => {
  const button = e.target.closest('button');
  if (!button) return;
  if ('login' in button.dataset) { closeStreakScreens(false); openAuthModal(); return; } // undangannya muncul lagi setelah masuk
  if ('later' in button.dataset) {
    sessionStorage.removeItem(INVITE_KEY);
    closeStreakScreens();
    showToast('Undangan bisa dibuka lagi dari tautannya');
    return;
  }
  if (!needField('invite-my-name', 'Isi namamu dulu')) return;
  const code = sessionStorage.getItem(INVITE_KEY);
  if (!await whileBusy(button, () => changeCircle('circle_join', { p_code: code, p_member_name: fieldValue('invite-my-name') }))) return;
  sessionStorage.removeItem(INVITE_KEY);
  openCircle();
  loadCircle(); // kirim status hari ini
  showToast('Alhamdulillah, sudah bergabung');
});

document.getElementById('streak-detail').addEventListener('click', e => {
  const simakButton = e.target.closest('[data-simak]');
  if (simakButton) { runReviewAction(simakButton); return; } // simak.js
  if (runMessageAction(e.target)) return; // pesan.js
  const action = e.target.closest('[data-circle]')?.dataset.circle;
  if (!action) return;
  const button = e.target.closest('button');
  ({
    create: openCreateSheet,
    code: openCodeSheet,
    invite: () => whileBusy(button, openInviteSheet),
    manage: openManageSheet,
    start: startMurojaah,
    resume: () => whileBusy(button, () => changeCircle('circle_pause', { p_on: false })),
    reload: () => whileBusy(button, loadCircle),
    login: () => { closeStreakScreens(false); openAuthModal(); },
    ...nudgeActions, // pengingat.js
  })[action](button);
});
