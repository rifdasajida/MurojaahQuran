-- Lingkaran teman: streak bareng untuk 2 sampai 10 orang. Dipanggil dari js/teman.js.
-- Jalankan sekali di Supabase > SQL Editor SEBELUM kode ini live. Aman dijalankan ulang.
--
-- Tabelnya tertutup untuk semua orang. Aplikasi hanya bisa lewat fungsi circle_* di bawah,
-- yang selalu memakai user dari token login. Teman hanya melihat nama, sudah murojaah atau
-- belum hari ini, dan sedang jeda atau tidak.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ── Tabel ──
create table if not exists public.circles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 24),
  code text not null unique,
  code_expires_at timestamptz not null,
  created_on date not null
);
create table if not exists public.circle_members (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles (id) on delete cascade,
  user_id uuid not null unique references auth.users (id) on delete cascade, -- satu orang satu lingkaran
  name text not null check (char_length(name) between 1 and 20),
  joined_on date not null,
  joined_at timestamptz not null default clock_timestamp()
);
create index if not exists circle_members_circle_id_idx on public.circle_members (circle_id);
create table if not exists public.circle_reads (
  member_id uuid not null references public.circle_members (id) on delete cascade,
  day date not null,
  primary key (member_id, day)
);
create table if not exists public.circle_pauses (
  member_id uuid not null references public.circle_members (id) on delete cascade,
  from_day date not null,
  to_day date, -- kosong = masih jeda
  primary key (member_id, from_day)
);
-- Hari yang sudah tercatat bareng. Sekali tercatat tidak hilang, walau anggotanya berubah.
create table if not exists public.circle_days (
  circle_id uuid not null references public.circles (id) on delete cascade,
  day date not null,
  primary key (circle_id, day)
);

alter table public.circles enable row level security;
alter table public.circle_members enable row level security;
alter table public.circle_reads enable row level security;
alter table public.circle_pauses enable row level security;
alter table public.circle_days enable row level security;
revoke all on public.circles, public.circle_members, public.circle_reads, public.circle_pauses, public.circle_days
  from public, anon, authenticated;

-- Lingkaran tanpa anggota ikut terhapus (keluar, atau akunnya dihapus)
create or replace function private.drop_empty_circle() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.circles c
  where c.id = old.circle_id
    and not exists (select 1 from public.circle_members m where m.circle_id = c.id);
  return null;
end; $$;
drop trigger if exists drop_empty_circle on public.circle_members;
create trigger drop_empty_circle after delete on public.circle_members
  for each row execute function private.drop_empty_circle();

-- ── Bantuan (tidak bisa dipanggil dari aplikasi) ──
create or replace function private.need_user() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'NOT_LOGGED_IN'; end if;
  return auth.uid();
end; $$;

-- Tanggal ikut zona waktu HP, jadi boleh beda paling banyak satu hari dari UTC
create or replace function private.check_today(p_today date) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_today is null or abs(p_today - (now() at time zone 'utc')::date) > 1 then
    raise exception 'DATE_INVALID';
  end if;
end; $$;

create or replace function private.new_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- tanpa I, O, 0, 1 supaya tidak tertukar
  bytes bytea;
  result text;
begin
  loop
    bytes := uuid_send(gen_random_uuid());
    result := '';
    for i in 0..5 loop
      result := result || substr(letters, get_byte(bytes, i) % 32 + 1, 1);
    end loop;
    exit when not exists (select 1 from public.circles where code = result);
  end loop;
  return result;
end; $$;

-- Yang sudah murojaah hari itu tetap dihitung murojaah, jadi jedanya baru terasa besok.
create or replace function private.is_paused(p_member uuid, p_day date) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.circle_pauses
    where member_id = p_member and from_day <= p_day and (to_day is null or to_day >= p_day)
  ) and not exists (
    select 1 from public.circle_reads where member_id = p_member and day = p_day
  );
$$;

-- Berapa orang lagi yang perlu murojaah supaya hari itu tercatat. NULL = belum bisa dihitung.
--   yang jeda tidak dihitung; yang baru bergabung hari itu hanya dihitung kalau sudah murojaah
--   1-2 orang: semua, 3-5 orang: 1 boleh terlewat, 6-10 orang: 2 boleh terlewat
create or replace function private.missing_reads(p_circle uuid, p_day date) returns integer
language plpgsql stable set search_path = '' as $$
declare
  total integer; present integer; active integer; done integer;
begin
  select count(*),
         count(*) filter (where not x.paused),
         count(*) filter (where not x.paused and (x.has_read or x.joined_on < p_day)),
         count(*) filter (where not x.paused and x.has_read)
    into total, present, active, done
  from (
    select m.joined_on,
           private.is_paused(m.id, p_day) as paused,
           exists (select 1 from public.circle_reads r where r.member_id = m.id and r.day = p_day) as has_read
    from public.circle_members m
    where m.circle_id = p_circle and m.joined_on <= p_day
  ) x;
  if total < 2 or present = 0 then return null; end if;
  return greatest(
    0,
    active - (case when active <= 2 then 0 when active <= 5 then 1 else 2 end) - done,
    least(present, 2) - done -- minimal dua orang, kecuali cuma satu yang tidak jeda
  );
end; $$;

-- Lingkarannya dikunci dulu: dua orang yang selesai bersamaan harus saling terlihat
create or replace function private.count_day(p_circle uuid, p_day date) returns void
language plpgsql volatile set search_path = '' as $$
begin
  perform 1 from public.circles where id = p_circle for update;
  if private.missing_reads(p_circle, p_day) = 0 then
    insert into public.circle_days (circle_id, day) values (p_circle, p_day) on conflict do nothing;
  end if;
end; $$;

-- Hari ini yang belum tercatat tidak memutus streak. Hari saat semua jeda dilewati.
create or replace function private.circle_streak(p_circle uuid, p_today date) returns integer
language plpgsql stable set search_path = '' as $$
declare
  d date := p_today;
  start_day date;
  n integer := 0;
begin
  select created_on into start_day from public.circles where id = p_circle;
  while d >= start_day loop
    if exists (select 1 from public.circle_days where circle_id = p_circle and day = d) then
      n := n + 1;
    elsif d < p_today and (
      not exists (select 1 from public.circle_members where circle_id = p_circle and joined_on <= d)
      or exists (select 1 from public.circle_members where circle_id = p_circle and joined_on <= d and not private.is_paused(id, d))
    ) then
      exit;
    end if;
    d := d - 1;
  end loop;
  return n;
end; $$;

create or replace function private.circle_json(p_user uuid, p_today date) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  me public.circle_members;
  c public.circles;
  streak integer;
  longest integer;
begin
  select * into me from public.circle_members where user_id = p_user;
  if not found then return null; end if;
  select * into c from public.circles where id = me.circle_id;
  streak := private.circle_streak(c.id, p_today);
  select coalesce(max(run), 0) into longest from (
    select count(*) as run from (
      select day - (row_number() over (order by day))::integer as grp from public.circle_days where circle_id = c.id
    ) g group by grp
  ) runs;
  return jsonb_build_object(
    'name', c.name,
    'code', case when c.code_expires_at > now() then c.code end,
    'code_expires_at', c.code_expires_at,
    'streak', streak,
    'longest', greatest(streak, longest),
    'missing', private.missing_reads(c.id, p_today),
    'days', (select coalesce(jsonb_agg(day order by day), '[]') from public.circle_days where circle_id = c.id and day > p_today - 7),
    'my_days', (select coalesce(jsonb_agg(day order by day), '[]') from public.circle_reads where member_id = me.id and day > p_today - 3),
    'joined_on', me.joined_on,
    'pause_on', exists (select 1 from public.circle_pauses where member_id = me.id and to_day is null),
    'members', (
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'name', m.name,
        'me', m.id = me.id,
        'read', exists (select 1 from public.circle_reads r where r.member_id = m.id and r.day = p_today),
        'paused', private.is_paused(m.id, p_today)
      ) order by m.joined_at, m.id) -- yang pertama = pengurus
      from public.circle_members m where m.circle_id = c.id
    )
  );
end; $$;

-- ── Fungsi untuk aplikasi ──
create or replace function public.circle_state(p_today date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.check_today(p_today);
  return private.circle_json(private.need_user(), p_today);
end; $$;

create or replace function public.circle_create(p_name text, p_member_name text, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.need_user();
  new_id uuid;
begin
  perform private.check_today(p_today);
  if exists (select 1 from public.circle_members where user_id = uid) then raise exception 'ALREADY_IN_CIRCLE'; end if;
  if coalesce(char_length(trim(p_name)), 0) not between 1 and 24
    or coalesce(char_length(trim(p_member_name)), 0) not between 1 and 20 then raise exception 'NAME_INVALID'; end if;
  insert into public.circles (name, code, code_expires_at, created_on)
    values (trim(p_name), private.new_code(), now() + interval '7 days', p_today) returning id into new_id;
  insert into public.circle_members (circle_id, user_id, name, joined_on) values (new_id, uid, trim(p_member_name), p_today);
  return private.circle_json(uid, p_today);
end; $$;

create or replace function public.circle_preview(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.circles;
begin
  perform private.need_user();
  select * into c from public.circles where code = upper(trim(p_code)) and code_expires_at > now();
  if not found then raise exception 'CODE_INVALID'; end if;
  return jsonb_build_object(
    'name', c.name,
    'host', (select m.name from public.circle_members m where m.circle_id = c.id order by m.joined_at, m.id limit 1),
    'count', (select count(*) from public.circle_members m where m.circle_id = c.id)
  );
end; $$;

create or replace function public.circle_join(p_code text, p_member_name text, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.need_user();
  c public.circles;
begin
  perform private.check_today(p_today);
  if coalesce(char_length(trim(p_member_name)), 0) not between 1 and 20 then raise exception 'NAME_INVALID'; end if;
  if exists (select 1 from public.circle_members where user_id = uid) then raise exception 'ALREADY_IN_CIRCLE'; end if;
  select * into c from public.circles where code = upper(trim(p_code)) and code_expires_at > now() for update;
  if not found then raise exception 'CODE_INVALID'; end if;
  if (select count(*) from public.circle_members where circle_id = c.id) >= 10 then raise exception 'CIRCLE_FULL'; end if;
  insert into public.circle_members (circle_id, user_id, name, joined_on) values (c.id, uid, trim(p_member_name), p_today);
  return private.circle_json(uid, p_today);
end; $$;

-- p_days: hari yang sudah murojaah. Kemarin ikut diterima untuk yang sempat offline.
create or replace function public.circle_checkin(p_days date[], p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.need_user();
  me public.circle_members;
  d date;
begin
  perform private.check_today(p_today);
  select * into me from public.circle_members where user_id = uid;
  if not found then return null; end if;
  for d in select distinct x from unnest(p_days) x where x between p_today - 1 and p_today and x >= me.joined_on order by x loop
    insert into public.circle_reads (member_id, day) values (me.id, d) on conflict do nothing;
    perform private.count_day(me.circle_id, d);
  end loop;
  return private.circle_json(uid, p_today);
end; $$;

create or replace function public.circle_pause(p_on boolean, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.need_user();
  me public.circle_members;
begin
  perform private.check_today(p_today);
  select * into me from public.circle_members where user_id = uid;
  if not found then return null; end if;
  if p_on then
    if not exists (select 1 from public.circle_pauses where member_id = me.id and to_day is null) then
      insert into public.circle_pauses (member_id, from_day) values (me.id, p_today)
        on conflict (member_id, from_day) do update set to_day = null;
    end if;
  else
    delete from public.circle_pauses where member_id = me.id and to_day is null and from_day >= p_today;
    update public.circle_pauses set to_day = p_today - 1 where member_id = me.id and to_day is null;
  end if;
  perform private.count_day(me.circle_id, p_today);
  return private.circle_json(uid, p_today);
end; $$;

create or replace function public.circle_new_code(p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.need_user();
begin
  perform private.check_today(p_today);
  update public.circles set code = private.new_code(), code_expires_at = now() + interval '7 days'
    where id = (select circle_id from public.circle_members where user_id = uid);
  return private.circle_json(uid, p_today);
end; $$;

create or replace function public.circle_leave(p_today date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.need_user();
  old_circle uuid;
begin
  perform private.check_today(p_today);
  delete from public.circle_members where user_id = uid returning circle_id into old_circle;
  if exists (select 1 from public.circles where id = old_circle) then
    perform private.count_day(old_circle, p_today);
  end if;
end; $$;

-- Hanya pengurus (anggota pertama). Kodenya diganti supaya yang dikeluarkan tidak bisa langsung masuk lagi.
create or replace function public.circle_remove(p_member uuid, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.need_user();
  me public.circle_members;
begin
  perform private.check_today(p_today);
  select * into me from public.circle_members where user_id = uid;
  if not found or p_member = me.id
    or me.id <> (select m.id from public.circle_members m where m.circle_id = me.circle_id order by m.joined_at, m.id limit 1)
  then raise exception 'NOT_ALLOWED'; end if;
  delete from public.circle_members where id = p_member and circle_id = me.circle_id;
  update public.circles set code = private.new_code(), code_expires_at = now() + interval '7 days' where id = me.circle_id;
  perform private.count_day(me.circle_id, p_today);
  return private.circle_json(uid, p_today);
end; $$;

-- ── Izin: hanya user yang login ──
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function
  public.circle_state(date), public.circle_create(text, text, date), public.circle_preview(text),
  public.circle_join(text, text, date), public.circle_checkin(date[], date), public.circle_pause(boolean, date),
  public.circle_new_code(date), public.circle_leave(date), public.circle_remove(uuid, date)
  from public, anon;
grant execute on function
  public.circle_state(date), public.circle_create(text, text, date), public.circle_preview(text),
  public.circle_join(text, text, date), public.circle_checkin(date[], date), public.circle_pause(boolean, date),
  public.circle_new_code(date), public.circle_leave(date), public.circle_remove(uuid, date)
  to authenticated;
