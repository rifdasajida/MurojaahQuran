-- ════════════════════════════════════════════════════════════
--  MINTA DISIMAK: satu rekaman setoran dikirim ke satu teman selingkaran untuk dikoreksi
--  Jalankan di Supabase SQL Editor setelah lingkaran-teman.sql dan pengingat.sql. Aman dijalankan ulang.
--  Dipanggil dari js/simak.js.
--
--  Siapa boleh mendengar apa:
--    rekaman setoran  -> teman yang dipilih, hanya selama permintaannya belum selesai
--    suara penyimak   -> yang meminta, setelah hasilnya dikirim
--  Salah satu keluar dari lingkaran atau menghapus akun: permintaan, catatan, dan izinnya ikut terhapus.
-- ════════════════════════════════════════════════════════════
create table if not exists public.circle_reviews (
  id uuid primary key default gen_random_uuid(),
  owner_member uuid not null references public.circle_members (id) on delete cascade,
  reviewer_member uuid not null references public.circle_members (id) on delete cascade,
  path text not null unique, -- lokasi rekaman di bucket setoran-audio; satu rekaman satu permintaan
  surah smallint not null check (surah between 1 and 114),
  from_ayah smallint not null check (from_ayah between 1 and 286),
  to_ayah smallint not null check (to_ayah between 1 and 286),
  seconds integer not null default 0 check (seconds between 0 and 36000),
  status text not null default 'waiting' check (status in ('waiting', 'declined', 'done')),
  notes jsonb not null default '[]',
  voices text[] not null default '{}', -- lokasi suara penyimak, disalin dari notes
  seen boolean not null default false,  -- hasilnya sudah dibuka yang meminta
  thanks text check (thanks in ('sent', 'seen')),
  pushed text[] not null default '{}',  -- notifikasi yang sudah dikirim, masing-masing sekali
  sent_at timestamptz not null default now(),
  done_at timestamptz,
  check (owner_member <> reviewer_member and from_ayah <= to_ayah)
);
create index if not exists circle_reviews_owner_idx on public.circle_reviews (owner_member);
create index if not exists circle_reviews_reviewer_idx on public.circle_reviews (reviewer_member);

-- Suara penyimak yang catatannya sudah terhapus. Filenya dihapus aplikasi penyimak lewat Storage API.
create table if not exists public.circle_review_trash (
  path text primary key,
  user_id uuid not null references auth.users (id) on delete cascade
);
create index if not exists circle_review_trash_user_idx on public.circle_review_trash (user_id);

alter table public.circle_reviews enable row level security;
alter table public.circle_review_trash enable row level security;
revoke all on public.circle_reviews, public.circle_review_trash from public, anon, authenticated;

create or replace function private.keep_review_trash() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.circle_review_trash (path, user_id)
    select v, u.id from unnest(old.voices) v join auth.users u on u.id::text = split_part(v, '/', 1)
    on conflict do nothing;
  return null;
end; $$;
drop trigger if exists keep_review_trash on public.circle_reviews;
create trigger keep_review_trash after delete on public.circle_reviews
  for each row execute function private.keep_review_trash();

-- ── Izin mendengar file ──
create or replace function public.review_can_hear(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.circle_reviews r
    join public.circle_members o on o.id = r.owner_member
    join public.circle_members v on v.id = r.reviewer_member
    where o.circle_id = v.circle_id
      and ((r.path = p_name and r.status = 'waiting' and v.user_id = auth.uid())
        or (p_name = any (r.voices) and r.status = 'done' and o.user_id = auth.uid()))
  );
$$;
drop policy if exists "Minta disimak: dengar yang dikirim ke saya" on storage.objects;
create policy "Minta disimak: dengar yang dikirim ke saya" on storage.objects
  for select to authenticated
  using (bucket_id = 'setoran-audio' and public.review_can_hear(name));

-- ── Bantuan ──
create or replace function private.my_member() returns public.circle_members
language plpgsql stable set search_path = '' as $$
declare
  me public.circle_members;
begin
  select * into me from public.circle_members where user_id = private.need_user();
  if not found then raise exception 'NOT_ALLOWED'; end if;
  return me;
end; $$;

create or replace function private.own_file(p_path text, p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select starts_with(p_path, p_user::text || '/')
    and exists (select 1 from storage.objects where bucket_id = 'setoran-audio' and name = p_path);
$$;

create or replace function private.review_json(p_user uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'mine', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'path', r.path, 'surah', r.surah, 'from', r.from_ayah, 'to', r.to_ayah, 'seconds', r.seconds,
        'member', v.id, 'name', v.name, 'status', r.status, 'seen', r.seen, 'thanks', r.thanks, 'sent_at', r.sent_at,
        'notes', case when r.status = 'done' then r.notes else '[]' end
      ) order by r.sent_at desc), '[]')
      from public.circle_reviews r
      join public.circle_members o on o.id = r.owner_member
      join public.circle_members v on v.id = r.reviewer_member
      where o.user_id = p_user
    ),
    'asked', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'path', r.path, 'surah', r.surah, 'from', r.from_ayah, 'to', r.to_ayah, 'seconds', r.seconds,
        'name', o.name, 'status', r.status, 'sent_at', r.sent_at
      ) order by r.sent_at), '[]')
      from public.circle_reviews r
      join public.circle_members o on o.id = r.owner_member
      join public.circle_members v on v.id = r.reviewer_member
      where v.user_id = p_user and (r.status = 'waiting' or r.thanks = 'sent')
    ),
    'trash', (select coalesce(jsonb_agg(path), '[]') from public.circle_review_trash where user_id = p_user)
  );
$$;

-- ── Dipanggil aplikasi ──
create or replace function public.review_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.review_json(private.need_user());
$$;

-- Meminta lagi untuk rekaman yang sama menggantikan permintaan sebelumnya
create or replace function public.review_ask(p_member uuid, p_path text, p_surah integer, p_from integer, p_to integer, p_seconds integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.circle_members := private.my_member();
begin
  if p_member = me.id or not exists (select 1 from public.circle_members where id = p_member and circle_id = me.circle_id)
    or private.own_file(p_path, me.user_id) is not true then raise exception 'NOT_ALLOWED'; end if;
  delete from public.circle_reviews where path = p_path;
  if (select count(*) from public.circle_reviews where owner_member = me.id and status = 'waiting') >= 10 then raise exception 'TOO_MANY'; end if;
  insert into public.circle_reviews (owner_member, reviewer_member, path, surah, from_ayah, to_ayah, seconds)
    values (me.id, p_member, p_path, p_surah, p_from, p_to, least(greatest(coalesce(p_seconds, 0), 0), 36000));
  return private.review_json(me.user_id);
end; $$;

-- Dibatalkan, atau rekamannya dihapus
create or replace function public.review_cancel(p_paths text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.need_user();
begin
  delete from public.circle_reviews r using public.circle_members o
    where o.id = r.owner_member and o.user_id = uid and r.path = any (p_paths);
  return private.review_json(uid);
end; $$;

create or replace function public.review_decline(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.circle_members := private.my_member();
begin
  update public.circle_reviews set status = 'declined' where id = p_id and reviewer_member = me.id and status = 'waiting';
  return private.review_json(me.user_id);
end; $$;

-- p_notes: [{ ayah, word, kind: 0 salah baca | 1 terlewat | 2 panjang pendek, text, at: detik di rekaman, voice: lokasi file, seconds }]
-- Disusun ulang di sini, jadi hanya isi yang dikenal yang tersimpan.
create or replace function public.review_send(p_id uuid, p_notes jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.circle_members := private.my_member();
  r public.circle_reviews;
  n jsonb;
  clean jsonb := '[]';
  files text[] := '{}';
  voice text;
begin
  select * into r from public.circle_reviews where id = p_id and reviewer_member = me.id and status = 'waiting' for update;
  if not found then raise exception 'GONE'; end if;
  if jsonb_typeof(p_notes) is distinct from 'array' or jsonb_array_length(p_notes) > 100 then raise exception 'NOTES_INVALID'; end if;
  for n in select * from jsonb_array_elements(p_notes) loop
    voice := n ->> 'voice';
    if (n ->> 'ayah')::integer between r.from_ayah and r.to_ayah is not true
      or (n ->> 'word')::integer between 0 and 300 is not true
      or (n ->> 'kind')::integer between 0 and 2 is not true
      or char_length(coalesce(n ->> 'text', '')) > 160
      or (voice is not null and (voice not like '%/simak\_%' or voice = any (files) or private.own_file(voice, me.user_id) is not true))
    then raise exception 'NOTES_INVALID'; end if;
    if voice is not null then files := files || voice; end if;
    clean := clean || jsonb_build_object(
      'ayah', (n ->> 'ayah')::integer, 'word', (n ->> 'word')::integer, 'kind', (n ->> 'kind')::integer,
      'text', trim(coalesce(n ->> 'text', '')), 'at', least(greatest(coalesce((n ->> 'at')::numeric, 0), 0), 36000),
      'voice', voice, 'seconds', case when voice is not null then least(greatest(coalesce((n ->> 'seconds')::integer, 1), 1), 60) end
    );
  end loop;
  update public.circle_reviews set status = 'done', notes = clean, voices = files, done_at = now() where id = p_id;
  return private.review_json(me.user_id);
end; $$;

create or replace function public.review_seen(p_id uuid, p_thanks boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.circle_members := private.my_member();
begin
  update public.circle_reviews set seen = true, thanks = case when p_thanks then coalesce(thanks, 'sent') else thanks end
    where id = p_id and owner_member = me.id and status = 'done';
  return private.review_json(me.user_id);
end; $$;

create or replace function public.review_thanks_seen(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.circle_members := private.my_member();
begin
  update public.circle_reviews set thanks = 'seen' where id = p_id and reviewer_member = me.id and thanks = 'sent';
  return private.review_json(me.user_id);
end; $$;

-- File yang benar-benar sudah tidak ada dicoret dari daftar
create or replace function public.review_clean() returns void
language sql security definer set search_path = '' as $$
  delete from public.circle_review_trash t where t.user_id = private.need_user()
    and not exists (select 1 from storage.objects where bucket_id = 'setoran-audio' and name = t.path);
$$;

-- ── Hanya untuk fungsi pengirim notifikasi (service_role) ──
-- minta: dari pemilik ke penyimak, hasil: dari penyimak ke pemilik, makasih: dari pemilik ke penyimak
create or replace function public.review_push(p_user uuid, p_id uuid, p_event text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.circle_reviews;
  sender public.circle_members;
  target public.circle_members;
begin
  select * into r from public.circle_reviews where id = p_id for update;
  if not found or p_event = any (r.pushed) then return null; end if;
  if not ((p_event = 'minta' and r.status = 'waiting') or (p_event = 'hasil' and r.status = 'done')
    or (p_event = 'makasih' and r.thanks is not null)) then return null; end if;
  select * into sender from public.circle_members where id = case p_event when 'hasil' then r.reviewer_member else r.owner_member end;
  select * into target from public.circle_members where id = case p_event when 'hasil' then r.owner_member else r.reviewer_member end;
  if sender.user_id <> p_user then raise exception 'NOT_ALLOWED'; end if;
  update public.circle_reviews set pushed = pushed || p_event where id = p_id;
  return jsonb_build_object('from', sender.name, 'devices', (
    select coalesce(jsonb_agg(jsonb_build_object('endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth)), '[]')
    from public.push_devices d where d.user_id = target.user_id
  ));
end; $$;

-- ── Izin ──
revoke execute on function private.keep_review_trash(), private.my_member(), private.own_file(text, uuid), private.review_json(uuid)
  from public, anon, authenticated;
revoke execute on function
  public.review_can_hear(text), public.review_state(), public.review_ask(uuid, text, integer, integer, integer, integer),
  public.review_cancel(text[]), public.review_decline(uuid), public.review_send(uuid, jsonb), public.review_seen(uuid, boolean),
  public.review_thanks_seen(uuid), public.review_clean(), public.review_push(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function
  public.review_can_hear(text), public.review_state(), public.review_ask(uuid, text, integer, integer, integer, integer),
  public.review_cancel(text[]), public.review_decline(uuid), public.review_send(uuid, jsonb), public.review_seen(uuid, boolean),
  public.review_thanks_seen(uuid), public.review_clean()
  to authenticated;
grant execute on function public.review_push(uuid, uuid, text) to service_role;
