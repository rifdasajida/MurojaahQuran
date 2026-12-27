-- ════════════════════════════════════════════════════════════
--  INGATKAN & APRESIASI: pesan antar teman selingkaran dan notifikasi push
--  Jalankan di Supabase SQL Editor setelah lingkaran-teman.sql. Aman dijalankan ulang.
--  Pengirim push-nya: supabase/functions/pengingat/index.ts
-- ════════════════════════════════════════════════════════════
alter table public.circle_members add column if not exists allow_nudge boolean not null default true;

-- Satu pesan per jenis, per teman, per hari
create table if not exists public.circle_nudges (
  from_member uuid not null references public.circle_members (id) on delete cascade,
  to_member uuid not null references public.circle_members (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('ingat', 'apresiasi')),
  message text not null check (char_length(message) between 1 and 100),
  created_at timestamptz not null default now(),
  primary key (from_member, to_member, day, kind)
);
-- Pesan menunggu sampai dibuka, lalu tersimpan di riwayat penerimanya
alter table public.circle_nudges add column if not exists id uuid not null default gen_random_uuid();
alter table public.circle_nudges add column if not exists read_at timestamptz;
create index if not exists circle_nudges_to_member_idx on public.circle_nudges (to_member, day);

-- Alamat push tiap perangkat. Hanya layanan push resmi, supaya server tidak bisa disuruh mengirim ke alamat lain.
create table if not exists public.push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (
    char_length(endpoint) <= 1000
    and endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.apple\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com)/'
  ),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  created_at timestamptz not null default now()
);
create index if not exists push_devices_user_id_idx on public.push_devices (user_id);

-- Kunci pengirim push. Dibuat sendiri oleh fungsi pengirim saat pertama dipakai.
create table if not exists private.push_keys (
  only_one boolean primary key default true check (only_one),
  public_key text not null,
  private_key text not null
);

alter table public.circle_nudges enable row level security;
alter table public.push_devices enable row level security;
alter table private.push_keys enable row level security;
revoke all on public.circle_nudges, public.push_devices, private.push_keys from public, anon, authenticated;

-- ── Dipanggil aplikasi ──
create or replace function public.nudge_state(p_today date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := private.need_user();
  me public.circle_members;
begin
  perform private.check_today(p_today);
  select * into me from public.circle_members where user_id = uid;
  if not found then return null; end if;
  return jsonb_build_object(
    'key', (select public_key from private.push_keys),
    'allow', me.allow_nudge,
    'members', (
      select coalesce(jsonb_object_agg(m.id, jsonb_build_object(
        'allow', m.allow_nudge,
        'push', exists (select 1 from public.push_devices d where d.user_id = m.user_id),
        'sent', (select coalesce(jsonb_agg(n.kind), '[]') from public.circle_nudges n where n.from_member = me.id and n.to_member = m.id and n.day = p_today)
      )), '{}')
      from public.circle_members m where m.circle_id = me.circle_id and m.id <> me.id
    ),
    'received', (
      select coalesce(jsonb_agg(jsonb_build_object('name', m.name, 'kind', n.kind, 'message', n.message) order by n.created_at desc), '[]')
      from public.circle_nudges n join public.circle_members m on m.id = n.from_member
      where n.to_member = me.id and n.day = p_today
    ),
    -- Riwayat pesan, terbaru dulu. 'received' di atas masih dipakai aplikasi versi lama yang belum dimuat ulang.
    'inbox', (
      select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'name', m.name, 'kind', n.kind, 'message', n.message, 'day', n.day, 'read', n.read_at is not null) order by n.created_at desc, n.id), '[]')
      from public.circle_nudges n join public.circle_members m on m.id = n.from_member
      where n.to_member = me.id
    )
  );
end; $$;

-- Penerima sudah membuka pesannya
create or replace function public.nudge_read(p_ids uuid[]) returns void
language sql security definer set search_path = '' as $$
  update public.circle_nudges n set read_at = now()
  from public.circle_members m
  where m.user_id = private.need_user() and n.to_member = m.id and n.id = any (p_ids) and n.read_at is null;
$$;

create or replace function public.nudge_allow(p_on boolean) returns void
language sql security definer set search_path = '' as $$
  update public.circle_members set allow_nudge = p_on where user_id = private.need_user();
$$;

create or replace function public.push_save(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.need_user();
begin
  insert into public.push_devices (user_id, endpoint, p256dh, auth) values (uid, p_endpoint, p_p256dh, p_auth)
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  -- Paling banyak 5 perangkat, yang terlama diganti
  delete from public.push_devices where user_id = uid and id not in (
    select id from public.push_devices where user_id = uid order by created_at desc limit 5
  );
end; $$;

create or replace function public.push_forget(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_devices where endpoint = p_endpoint and user_id = private.need_user();
$$;

-- ── Hanya untuk fungsi pengirim (service_role) ──
-- Mencatat pesannya, lalu membalas alamat push yang perlu dikirimi.
-- 'ingat' hanya untuk yang belum murojaah hari ini, 'apresiasi' hanya untuk yang sudah.
create or replace function public.nudge_send(p_user uuid, p_members uuid[], p_kind text, p_message text, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.circle_members;
  m public.circle_members;
  result jsonb := '[]';
begin
  perform private.check_today(p_today);
  select * into me from public.circle_members where user_id = p_user;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  for m in
    select x.* from public.circle_members x
    where x.id = any (p_members) and x.circle_id = me.circle_id and x.id <> me.id
      and x.allow_nudge and not private.is_paused(x.id, p_today)
      and (p_kind = 'apresiasi') = exists (select 1 from public.circle_reads r where r.member_id = x.id and r.day = p_today)
  loop
    insert into public.circle_nudges (from_member, to_member, day, kind, message)
      values (me.id, m.id, p_today, p_kind, p_message) on conflict do nothing;
    if found then
      -- Yang disimpan 100 pesan terakhir
      delete from public.circle_nudges where to_member = m.id and id not in (
        select n.id from public.circle_nudges n where n.to_member = m.id order by n.created_at desc, n.id limit 100
      );
      result := result || jsonb_build_object('from', me.name, 'devices', (
        select coalesce(jsonb_agg(jsonb_build_object('endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth)), '[]')
        from public.push_devices d where d.user_id = m.user_id
      ));
    end if;
  end loop;
  return result;
end; $$;

create or replace function public.push_key(p_public text default null, p_private text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_public is not null then
    insert into private.push_keys (public_key, private_key) values (p_public, p_private) on conflict do nothing;
  end if;
  return (select jsonb_build_object('publicKey', public_key, 'privateKey', private_key) from private.push_keys);
end; $$;

-- Perangkat yang sudah mencabut izinnya
create or replace function public.push_drop(p_endpoints text[]) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_devices where endpoint = any (p_endpoints);
$$;

-- ── Izin ──
revoke execute on function
  public.nudge_state(date), public.nudge_read(uuid[]), public.nudge_allow(boolean), public.push_save(text, text, text), public.push_forget(text),
  public.nudge_send(uuid, uuid[], text, text, date), public.push_key(text, text), public.push_drop(text[])
  from public, anon, authenticated;
grant execute on function
  public.nudge_state(date), public.nudge_read(uuid[]), public.nudge_allow(boolean), public.push_save(text, text, text), public.push_forget(text)
  to authenticated;
grant execute on function
  public.nudge_send(uuid, uuid[], text, text, date), public.push_key(text, text), public.push_drop(text[])
  to service_role;
