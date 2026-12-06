-- 017: (a) buang 2FA: is_admin() tidak lagi menuntut aal2; faktor TOTP dipadam (kebenaran pemilik).
--      (b) notifikasi tempahan baharu kepada admin melalui Edge Function `notify-admin` (Telegram).
-- Notifikasi tidak mengandungi nama, telefon atau alamat; hanya rujukan, pakej, masa dan jumlah.

-- (a)
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users where user_id = (select auth.uid()));
$$;
delete from auth.mfa_factors f where exists (select 1 from public.admin_users a where a.user_id = f.user_id);

-- (b)
create extension if not exists pg_net;

create table if not exists m02_private.admin_notifications (
  booking_id bigint primary key references public.bookings(id),
  claimed_at timestamptz not null default now()
);

-- Dipanggil Edge Function (service_role). Pulang butiran sekali sahaja bagi setiap tempahan baharu (<15 minit).
create or replace function public.claim_admin_notification(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bookings; n int;
begin
  select * into b from public.bookings where id = p_id and created_at > now() - interval '15 minutes';
  if b.id is null then return null; end if;
  insert into m02_private.admin_notifications(booking_id) values (p_id) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then return null; end if;
  return jsonb_build_object('ref', b.ref, 'service', b.service, 'date', b.booking_date, 'time', b.booking_time,
    'total', coalesce(b.total_amount, b.price), 'deposit', coalesce(b.deposit_amount, b.deposit), 'hold_expires_at', b.hold_expires_at);
end $$;

create or replace function public.release_admin_notification(p_id bigint) returns void
language sql security definer set search_path = '' as $$
  delete from m02_private.admin_notifications where booking_id = p_id $$;

revoke all on function public.claim_admin_notification(bigint), public.release_admin_notification(bigint) from public, anon, authenticated;
grant execute on function public.claim_admin_notification(bigint), public.release_admin_notification(bigint) to service_role;
alter table m02_private.admin_notifications enable row level security;
revoke all on m02_private.admin_notifications from anon, authenticated;

create or replace function m02_private.notify_new_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform net.http_post(url := 'https://qrftnqmxclkhqossmtxs.supabase.co/functions/v1/notify-admin',
      headers := '{"Content-Type":"application/json"}'::jsonb,
      body := jsonb_build_object('booking_id', new.id));
  exception when others then null;  -- notifikasi tidak boleh menggagalkan tempahan
  end;
  return null;
end $$;
revoke all on function m02_private.notify_new_booking() from public, anon, authenticated;
drop trigger if exists trg_z_notify_new_booking on public.bookings;
create trigger trg_z_notify_new_booking after insert on public.bookings
  for each row execute function m02_private.notify_new_booking();
