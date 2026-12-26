-- Hapus akun milik user yang sedang login. Dipanggil dari js/akun.js.
-- Jalankan sekali di Supabase > SQL Editor SEBELUM kode ini live.
--
-- Balasan:
--   false = masih ada file rekaman; tidak ada yang dihapus (file harus dihapus lewat Storage API dulu)
--   true  = data dan akun sudah terhapus
create or replace function public.delete_my_account()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid(); -- selalu dari token login, tidak bisa diisi dari luar
begin
  if uid is null then
    raise exception 'Belum masuk';
  end if;

  if exists (
    select 1 from storage.objects
    where bucket_id = 'setoran-audio' and name like uid::text || '/%'
  ) then
    return false;
  end if;

  delete from public.setoran where user_id = uid;
  delete from public.hafalanku where user_id = uid;
  delete from auth.users where id = uid;
  return true;
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
