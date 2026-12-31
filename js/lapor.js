// ════════════════════════════════════════════════════════════
//  LAPORAN MASALAH: catatan singkat ke pengelola saat ada yang gagal
//  Dimuat paling awal dan berdiri sendiri, supaya tetap jalan walau berkas lain gagal dimuat.
//  Penerimanya: supabase/laporan-masalah.sql
//
//  Yang dikirim: jenis masalah, pesan teknis, halaman, tipe HP, browser, dan kode perangkat.
//  JANGAN kirim suara, isi bacaan, email, atau pesan teman. Nama dicocokkan di server dari akunnya.
// ════════════════════════════════════════════════════════════
(() => {
  const URL_SERVER = 'https://jhbzstmcewffldjgsgtz.supabase.co';
  const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpoYnpzdG1jZXdmZmxkamdzZ3R6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMxOTM3NzAsImV4cCI6MjA4ODc2OTc3MH0.lTrwLGVrAKhsMp23u-yGX230KZHfCkU8ZjB0-duMq5o';
  const QUEUE = 'murajaah_laporan', CODE = 'murajaah_kode_perangkat';
  const MAX_WAITING = 20, MAX_PER_VISIT = 30, REPEAT_MS = 60000;
  const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);

  let memory = {}; // pengganti kalau penyimpanan browser ditutup
  const read = key => { try { return localStorage.getItem(key); } catch (e) { return memory[key] ?? null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch (e) { memory[key] = value; } };
  const parse = text => { try { return JSON.parse(text); } catch (e) { return null; } };

  // Kode acak, bukan dari ciri HP-nya. Tanpa huruf dan angka yang mirip.
  function deviceCode() {
    let code = read(CODE);
    if (!/^[A-Z0-9]{5}$/.test(code || '')) {
      const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
      code = [...crypto.getRandomValues(new Uint8Array(5))].map(n => letters[n % letters.length]).join('');
      write(CODE, code);
    }
    return code;
  }

  // ── Akun yang sedang masuk ──
  const session = () => parse(read('sb-jhbzstmcewffldjgsgtz-auth-token'));
  async function accessToken() {
    const saved = session();
    if (!saved?.access_token) return null;
    if (saved.expires_at * 1000 > Date.now() + 10000) return saved.access_token;
    // Kedaluwarsa: biarkan pustaka Supabase memperbaruinya, tapi jangan ditunggu selamanya
    try {
      const fresh = await Promise.race([sbClient.auth.getSession(), new Promise(done => setTimeout(done, 5000))]);
      return fresh?.data?.session?.access_token || null;
    } catch (e) { return null; }
  }

  // ── HP dan browser ──
  async function device() {
    const ua = navigator.userAgent, pick = pattern => (ua.match(pattern) || [])[1];
    let phone = '';
    try { // Chrome di Android menyembunyikan tipe HP dari alamat browsernya
      const more = await navigator.userAgentData?.getHighEntropyValues(['model', 'platformVersion']);
      if (more?.model || more?.platform === 'Android') phone = `${more.model || 'Android'} · Android ${parseInt(more.platformVersion) || '?'}`;
    } catch (e) {}
    if (!phone) {
      const ios = pick(/OS (\d+_\d+)[_\d]* like Mac/), android = pick(/Android ([\d.]+)/);
      phone = ios ? `${/iPad/.test(ua) ? 'iPad' : 'iPhone'} · iOS ${ios.replace('_', '.')}`
        : android ? `${(pick(/Android [\d.]+; ([^;)]+)/) || 'HP').replace(/ Build.*/, '')} · Android ${android}`
        : /Mac/.test(ua) ? (navigator.maxTouchPoints > 1 ? 'iPad' : 'Mac') : /Windows/.test(ua) ? 'Windows' : 'Lainnya';
    }
    const names = [['Instagram', /Instagram ([\d]+)/], ['Facebook', /FBAV\/(\d+)/], ['Samsung Internet', /SamsungBrowser\/(\d+)/], ['Opera', /OPR\/(\d+)/], ['Edge', /Edg\w*\/(\d+)/],
      ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/], ['Chrome', /(?:Chrome|CriOS)\/(\d+)/], ['Safari', /Version\/([\d.]+).*Safari/]];
    const [name, version] = names.map(([n, p]) => [n, pick(p)]).find(([, v]) => v) || ['Lainnya', ''];
    const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
    return { phone, browser: `${name} ${version}${installed ? ' (layar utama)' : ''}`.trim() };
  }

  // Pesan teknis kadang memuat alamat lengkap: buang email, id, dan isi sesudah tanda tanya
  const clean = text => String(text || '').replace(/[?#][^\s:)]*/g, '').replace(/[^\s@]+@[^\s@]+/g, '[email]')
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, '[id]').replace(/eyJ[\w.-]+/g, '[token]')
    .replace(/[\u0600-\u06FF\uFB50-\uFEFF]+/g, '…').slice(0, 300);
  const describe = e => !e || typeof e === 'string' ? e || ''
    : [e.name || e.error, e.code || e.status || e.statusCode, e.message].filter(Boolean).join(' ');

  // ── Mencatat ──
  const last = new Map();
  let count = 0;
  // e = error, kode error, atau tulisan. where = bagian aplikasinya.
  function reportProblem(kind, e, where = '') {
    try {
      const text = describe(e);
      if (/^[A-Z][A-Z_]+$/.test(e?.message || '')) return; // jawaban wajar dari server, misalnya kode undangan sudah habis
      if (!navigator.onLine && !/rekaman/i.test(kind)) return; // internetnya memang mati
      const detail = clean([where, text, navigator.onLine ? '' : 'offline'].filter(Boolean).join(' | ')), same = kind + detail;
      if (Date.now() - last.get(same) < REPEAT_MS || count >= MAX_PER_VISIT) return;
      last.set(same, Date.now());
      count++;
      const waiting = parse(read(QUEUE)) || [];
      waiting.push({ id: Math.random().toString(36).slice(2), who: session()?.user?.id || null, at: new Date().toISOString(), kind, detail,
        page: (location.hash.match(/^#([a-z]{1,20})$/) || [, 'beranda'])[1] });
      write(QUEUE, JSON.stringify(waiting.slice(-MAX_WAITING)));
      send();
    } catch (err) {} // pelapor tidak boleh ikut merusak aplikasi
  }

  // ── Mengirim ──
  let sending = false, again = false;
  async function send() {
    if (sending) { again = true; return; }
    if (LOCAL && !window.testReports) return;
    sending = true;
    try {
      const drop = id => write(QUEUE, JSON.stringify((parse(read(QUEUE)) || []).filter(r => r.id !== id)));
      const waiting = parse(read(QUEUE)) || [];
      if (!waiting.length) return;
      const phone = await device();
      const version = document.querySelector('script[src*="app.js"]')?.src.split('v=')[1] || '?';
      const app = version + (location.hostname === 'smartmurojaahquran.vercel.app' || LOCAL ? '' : ' preview');
      for (const { id, who, ...report } of waiting) {
        // Akunnya sudah keluar atau berganti: jangan dicatat atas nama orang lain
        if (who && who !== session()?.user?.id) { drop(id); continue; }
        const token = who ? await accessToken() : null;
        const res = await fetch(`${URL_SERVER}/rest/v1/rpc/report_problem`, {
          method: 'POST', keepalive: true,
          headers: { apikey: KEY, Authorization: `Bearer ${token || KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p: { ...report, ...phone, app, device: deviceCode() } }),
        });
        if (res.ok || res.status === 400) drop(id);
        else break; // servernya belum siap: dicoba lagi saat aplikasi dibuka berikutnya
      }
    } catch (e) { // tidak ada internet: menunggu
    } finally {
      sending = false;
      if (again) { again = false; send(); }
    }
  }
  window.addEventListener('online', send);
  window.addEventListener('load', () => setTimeout(send, 3000));

  // ── Error yang tidak tertangkap ──
  const ours = url => !url || String(url).startsWith(location.origin);
  const place = (file, line) => file ? `${String(file).split('/').pop().split('?')[0] || 'index'}:${line}` : '';
  window.addEventListener('error', e => {
    const el = e.target;
    if (el && el !== window) { // berkas gagal dimuat; penghitung pengunjung yang diblokir tidak perlu dilaporkan
      const file = el.tagName === 'SCRIPT' ? el.src : el.tagName === 'LINK' ? el.href : '';
      if (file && ours(file)) reportProblem('Berkas gagal dimuat', place(file, '').replace(/:$/, ''));
      return;
    }
    if (!e.filename || !ours(e.filename) || /ResizeObserver/.test(e.message)) return; // dari ekstensi browser
    reportProblem('Aplikasi error', e.message, place(e.filename, e.lineno));
  }, true);
  window.addEventListener('unhandledrejection', e => {
    const why = e.reason, from = (why?.stack || '').match(/(https?:\/\/[^\s)]+?):(\d+):\d+/);
    if (['AbortError', 'NotAllowedError'].includes(why?.name) || /failed to fetch|load failed|networkerror/i.test(why?.message || '')) return;
    if (/-extension:\/\//.test(why?.stack || '') || (from && !ours(from[1]))) return;
    reportProblem('Aplikasi error', why, from ? place(from[1], from[2]) : '');
  });

  // Kembali dari halaman masuk Google dengan error. Batal masuk bukan masalah.
  const back = new URLSearchParams(location.search + '&' + location.hash.slice(1));
  if (back.get('error') && back.get('error') !== 'access_denied') reportProblem('Gagal masuk', back.get('error_description') || back.get('error'));

  // ── Kode perangkat di layar ──
  const showCode = () => document.querySelectorAll('[data-device-code]').forEach(el => { el.textContent = `Kode perangkat: ${deviceCode()}`; });
  document.addEventListener('DOMContentLoaded', showCode);

  Object.assign(window, { reportProblem, deviceCode, showDeviceCode: showCode });
})();
