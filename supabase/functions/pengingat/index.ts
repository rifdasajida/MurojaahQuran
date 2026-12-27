// ════════════════════════════════════════════════════════════
//  PENGIRIM NOTIFIKASI: Ingatkan & Apresiasi
//  Supabase Edge Function bernama "pengingat". JavaScript biasa, tanpa pustaka luar.
//  { action: 'key' }                               -> { key }   kunci publik untuk mendaftarkan perangkat
//  { members: [id], kind: 'ingat' | 'apresiasi', message: 'isi pesan', today: tanggal } -> { recorded, pushed }
//  { action: 'simak', id, event: 'minta' | 'hasil' | 'makasih' }  -> { pushed }   kabar Minta disimak
//  Siapa boleh mengirim ke siapa diputuskan di supabase/pengingat.sql (nudge_send)
//  dan supabase/minta-disimak.sql (review_push).
// ════════════════════════════════════════════════════════════

const SITE = 'https://smartmurojaahquran.vercel.app';
const KINDS = ['ingat', 'apresiasi'];
const EVENTS = ['minta', 'hasil', 'makasih'];
const TTL = 6 * 3600; // detik. Lewat dari ini, pengingat hari ini sudah tidak berguna

const utf8 = (s) => new TextEncoder().encode(s);
export const toB64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const join = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};

const EC = { name: 'ECDH', namedCurve: 'P-256' };
// Kunci publik 65 byte (0x04, x, y) dan kunci privat 32 byte menjadi JWK
const toJwk = (pub, priv) => ({ kty: 'EC', crv: 'P-256', x: toB64(pub.slice(1, 33)), y: toB64(pub.slice(33, 65)), d: priv });

async function hkdf(salt, secret, info, length) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

// Isi notifikasi disandikan untuk perangkat tujuan (RFC 8291, aes128gcm)
export async function encrypt(device, text, own, salt) {
  const theirs = fromB64(device.p256dh);
  const ours = new Uint8Array(await crypto.subtle.exportKey('raw', own.publicKey));
  const theirKey = await crypto.subtle.importKey('raw', theirs, EC, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirKey }, own.privateKey, 256));
  const secret = await hkdf(fromB64(device.auth), shared, join(utf8('WebPush: info\0'), theirs, ours), 32);
  const contentKey = await hkdf(salt, secret, utf8('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, secret, utf8('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', contentKey, 'AES-GCM', false, ['encrypt']);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, join(utf8(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, body);
}

// Tanda pengenal pengirim untuk layanan push (RFC 8292, VAPID)
export async function vapid(endpoint, keys) {
  const part = (o) => toB64(utf8(JSON.stringify(o)));
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SITE })}`;
  const key = await crypto.subtle.importKey('jwk', toJwk(fromB64(keys.publicKey), keys.privateKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sign = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(unsigned)));
  return `vapid t=${unsigned}.${toB64(sign)}, k=${keys.publicKey}`;
}

// Prioritas tinggi: dengan 'normal', Android yang sedang hemat baterai boleh menundanya
async function push(device, payload, keys) {
  const own = await crypto.subtle.generateKey(EC, true, ['deriveBits']);
  return fetch(device.endpoint, {
    method: 'POST',
    headers: { Authorization: await vapid(device.endpoint, keys), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(TTL), Urgency: 'high' },
    body: await encrypt(device, JSON.stringify(payload), own, crypto.getRandomValues(new Uint8Array(16))),
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
}

export function createHandler(env) {
  const url = env('SUPABASE_URL'), secret = env('SUPABASE_SERVICE_ROLE_KEY');

  async function rpc(name, args) {
    const res = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: secret, Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${name}: ${res.status} ${text}`);
    return text ? JSON.parse(text) : null;
  }

  async function getKeys() {
    const saved = await rpc('push_key', {});
    if (saved) return saved;
    const pair = await crypto.subtle.generateKey(EC, true, ['deriveBits']);
    const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
    return rpc('push_key', { p_public: toB64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), p_private: jwk.d });
  }

  // Kirim ke semua perangkat seseorang. Return jumlah yang diterima layanan push
  async function pushAll(devices, payload, keys) {
    const gone = [];
    const results = await Promise.all(devices.map(async (device) => {
      try {
        const res = await push(device, payload, keys);
        if (res.status === 404 || res.status === 410) gone.push(device.endpoint);
        else if (!res.ok) console.error('Push ditolak:', res.status, await res.text());
        return res.ok;
      } catch (e) {
        console.error('Push gagal:', e);
        return false;
      }
    }));
    if (gone.length) await rpc('push_drop', { p_endpoints: gone });
    return results.filter(Boolean).length;
  }

  return async (req) => {
    const reply = (body, status = 200) => new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' },
    });
    if (req.method === 'OPTIONS') return reply({});
    try {
      const who = await fetch(`${url}/auth/v1/user`, { headers: { apikey: secret, Authorization: req.headers.get('Authorization') || '' } });
      const user = who.ok ? await who.json() : null;
      if (!user?.id) return reply({ error: 'NOT_LOGGED_IN' }, 401);

      const { action, members, kind, message, today, id, event } = await req.json();
      const keys = await getKeys();
      if (action === 'key') return reply({ key: keys.publicKey });

      if (action === 'simak') {
        if (typeof id !== 'string' || !EVENTS.includes(event)) return reply({ error: 'BAD_REQUEST' }, 400);
        const target = await rpc('review_push', { p_user: user.id, p_id: id, p_event: event });
        return reply({ pushed: target ? await pushAll(target.devices, { from: target.from, kind: event }, keys) : 0 });
      }

      if (!Array.isArray(members) || members.length > 9 || !KINDS.includes(kind)) return reply({ error: 'BAD_REQUEST' }, 400);
      const text = String(message ?? '').replace(/[\p{Cc}\s]+/gu, ' ').trim();
      if (!text || [...text].length > 100) return reply({ error: 'BAD_REQUEST' }, 400);
      const nudges = await rpc('nudge_send', { p_user: user.id, p_members: members, p_kind: kind, p_message: text, p_today: today });

      const pushed = await Promise.all(nudges.map((n) => pushAll(n.devices, { from: n.from, kind, text }, keys)));
      return reply({ recorded: nudges.length, pushed: pushed.reduce((a, b) => a + b, 0) });
    } catch (e) {
      console.error(e);
      return reply({ error: 'FAILED' }, 500);
    }
  };
}

if (globalThis.Deno) Deno.serve(createHandler((name) => Deno.env.get(name) ?? ''));
