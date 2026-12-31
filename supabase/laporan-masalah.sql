-- ════════════════════════════════════════════════════════════
--  LAPORAN MASALAH: catatan singkat saat ada yang gagal di HP pengguna
--  Jalankan di Supabase SQL Editor setelah lingkaran-teman.sql. Aman dijalankan ulang.
--  Dikirim dari js/lapor.js, dengan atau tanpa login.
--
--  Cara melihat: Table Editor > pilih schema "private" > laporan
--  Tabel dan daftarnya ada di schema private, jadi tidak bisa dibaca lewat aplikasi.
--  Terhapus sendiri setelah 30 hari, atau saat pengguna menghapus akunnya.
-- ════════════════════════════════════════════════════════════
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.problem_reports (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete cascade, -- kosong = belum login
  device text not null check (device ~ '^[A-Z0-9]{5}$'),     -- kode acak, terlihat di aplikasi
  kind text not null check (char_length(kind) between 1 and 60),
  detail text not null default '' check (char_length(detail) <= 300),
  page text not null default '' check (char_length(page) <= 20),
  phone text not null default '' check (char_length(phone) <= 60),
  browser text not null default '' check (char_length(browser) <= 60),
  app text not null default '' check (char_length(app) <= 40),
  times integer not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  received_at timestamptz not null default now() -- jam server, untuk batas harian: tidak bisa diisi dari luar
);
create index if not exists problem_reports_device_idx on private.problem_reports (device, received_at);
create index if not exists problem_reports_user_idx on private.problem_reports (user_id, received_at);
create index if not exists problem_reports_last_idx on private.problem_reports (last_at);
alter table private.problem_reports enable row level security;
revoke all on private.problem_reports from public, anon, authenticated;

-- Satu-satunya jalan masuk. Return false = tidak dicatat karena sudah terlalu banyak.
create or replace function public.report_problem(p jsonb) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); -- selalu dari token login, tidak bisa diisi dari luar
  dev text := upper(p ->> 'device');
  what text := left(btrim(p ->> 'kind'), 60);
  more text := left(coalesce(p ->> 'detail', ''), 300);
  happened timestamptz := now();
begin
  if dev is null or dev !~ '^[A-Z0-9]{5}$' or coalesce(what, '') = '' then raise exception 'BAD_REPORT'; end if;
  if uid is not null and not exists (select 1 from auth.users where id = uid) then return false; end if; -- akunnya baru dihapus

  -- Yang tertahan saat offline dikirim belakangan: pakai jam kejadiannya, selama masuk akal
  begin
    happened := least(now(), greatest(now() - interval '7 days', coalesce((p ->> 'at')::timestamptz, now())));
  exception when others then happened := now();
  end;

  delete from private.problem_reports where last_at < now() - interval '30 days';

  -- Masalah yang sama di HP yang sama dalam sehari cukup satu baris
  update private.problem_reports r set times = least(r.times + 1, 9999), last_at = greatest(r.last_at, happened)
  where r.id = (
    select x.id from private.problem_reports x
    where x.device = dev and x.user_id is not distinct from uid and x.kind = what and x.detail = more
      and x.first_at > happened - interval '1 day'
    order by x.id desc limit 1
  );
  if found then return true; end if;

  -- Batas per hari, supaya tabelnya tidak bisa dibanjiri. Yang belum login punya batas sendiri,
  -- jadi tidak bisa menutup laporan dari yang sudah login.
  if uid is not null then
    if (select count(*) from private.problem_reports where user_id = uid and received_at > now() - interval '1 day') >= 40 then return false; end if;
  elsif (select count(*) from private.problem_reports where user_id is null and device = dev and received_at > now() - interval '1 day') >= 20
     or (select count(*) from private.problem_reports where user_id is null and received_at > now() - interval '1 day') >= 1000 then
    return false;
  end if;

  insert into private.problem_reports (user_id, device, kind, detail, page, phone, browser, app, first_at, last_at)
    values (uid, dev, what, more, left(coalesce(p ->> 'page', ''), 20), left(coalesce(p ->> 'phone', ''), 60),
      left(coalesce(p ->> 'browser', ''), 60), left(coalesce(p ->> 'app', ''), 40), happened, happened);
  return true;
end; $$;
revoke execute on function public.report_problem(jsonb) from public;
grant execute on function public.report_problem(jsonb) to anon, authenticated;

-- ── Daftar untuk dibaca pengelola ──
-- Namanya dicocokkan saat dibuka, tidak disalin ke tabel laporan.
create or replace view private.laporan as
  select
    to_char(r.last_at at time zone 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') as waktu_wib,
    case when r.user_id is null then 'Belum login'
      else coalesce(nullif(u.raw_user_meta_data ->> 'full_name', ''), nullif(u.raw_user_meta_data ->> 'name', ''), split_part(u.email, '@', 1), '?') end as nama,
    r.kind as masalah,
    r.phone as hp,
    r.browser,
    r.page as halaman,
    r.times as berapa_kali,
    r.detail,
    r.device as kode_perangkat,
    r.app as versi
  from private.problem_reports r left join auth.users u on u.id = r.user_id
  where r.last_at > now() - interval '30 days'
  order by r.last_at desc, r.id desc;
revoke all on private.laporan from public, anon, authenticated;

-- Hapus yang lama tiap hari, walau tidak ada laporan baru yang masuk
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('hapus-laporan-lama', '17 20 * * *', $job$delete from private.problem_reports where last_at < now() - interval '30 days'$job$);
exception when others then
  raise notice 'Jadwal hapus otomatis belum terpasang (%). Laporan lama tetap dihapus saat ada laporan baru.', sqlerrm;
end $$;
