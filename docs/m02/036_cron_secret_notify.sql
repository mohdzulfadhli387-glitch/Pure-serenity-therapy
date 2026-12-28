-- 036_cron_secret_notify.sql (Fasa 1 hardening staging)
-- Lengkapkan panggilan cron/pemicu ke notify-admin dengan header x-cron-secret.
-- 017_no_mfa_admin_notify.sql mencipta m02_private.notify_new_booking() tanpa header;
-- fungsi Edge notify-admin kini gagal-tutup jika x-cron-secret tiada.
-- Guna corak Vault sedia ada (nama rahsia: cron_secret) seperti 030_keamanan.sql.
-- Tiada nilai rahsia disimpan dalam repo.
--
-- Kegagalan-ketaraan (fail-visible): jika rahsia Vault tiada/kosong, fungsi cron
-- mesti ralat (cron.job_run_details status='failed'), bukan menghantar header kosong
-- atau menelan ralat. Panggilan HTTP juga tidak lagi ditelan secara senyap.

create or replace function m02_private.require_cron_secret() returns text
language plpgsql stable security definer set search_path = '' as $$
declare s text;
begin
  select decrypted_secret into s from vault.decrypted_secrets where name = 'cron_secret';
  if s is null or btrim(s) = '' then
    raise exception 'cron_secret tiada atau kosong dalam vault' using errcode = 'P0001';
  end if;
  return s;
end $$;
revoke all on function m02_private.require_cron_secret() from public, anon, authenticated;

create or replace function m02_private.notify_new_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform net.http_post(
      url := 'https://qrftnqmxclkhqossmtxs.supabase.co/functions/v1/notify-admin',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', m02_private.require_cron_secret()
      ),
      body := jsonb_build_object('booking_id', new.id),
      timeout_milliseconds := 15000
    );
  exception when others then
    -- notifikasi tidak boleh menggagalkan tempahan, tetapi ralat mesti kelihatan dalam log
    raise warning 'notify_new_booking gagal: %', sqlerrm;
  end;
  return null;
end $$;

revoke all on function m02_private.notify_new_booking() from public, anon, authenticated;

-- 019: sandaran mingguan ke Edge `backup-bookings` (sebelum ini tanpa header).
create or replace function m02_private.nightly_backup() returns void
language plpgsql security definer set search_path = '' as $$
declare s text;
begin
  s := m02_private.require_cron_secret();
  perform net.http_post(
    url := 'https://qrftnqmxclkhqossmtxs.supabase.co/functions/v1/backup-bookings',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', s
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end $$;
revoke all on function m02_private.nightly_backup() from public, anon, authenticated;

-- 019: peringatan hold hampir luput ke Edge `notify-admin` (sebelum ini tanpa header).
create or replace function m02_private.remind_expiring() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0; errs int := 0; s text;
begin
  s := m02_private.require_cron_secret();
  for r in select c.booking_id from m02_private.payment_claims c join public.bookings b on b.id = c.booking_id
            where c.reminded_at is null and b.booking_status = 'pending_payment'
              and b.hold_expires_at > now() and b.hold_expires_at <= now() + interval '12 minutes' loop
    begin
      perform net.http_post(
        url := 'https://qrftnqmxclkhqossmtxs.supabase.co/functions/v1/notify-admin',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', s
        ),
        body := jsonb_build_object('booking_id', r.booking_id, 'kind', 'expiring'),
        timeout_milliseconds := 15000
      );
      n := n + 1;
    exception when others then
      errs := errs + 1;
      raise warning 'remind_expiring booking % gagal: %', r.booking_id, sqlerrm;
    end;
  end loop;
  if errs > 0 then
    raise exception 'remind_expiring: % panggilan gagal', errs using errcode = 'P0001';
  end if;
  return n;
end $$;
revoke all on function m02_private.remind_expiring() from public, anon, authenticated;

-- 020: pemantau kesihatan ke Edge `health-check` (sebelum ini tanpa header).
create or replace function m02_private.run_health_check() returns void
language plpgsql security definer set search_path = '' as $$
declare s text;
begin
  s := m02_private.require_cron_secret();
  perform net.http_post(
    url := 'https://qrftnqmxclkhqossmtxs.supabase.co/functions/v1/health-check',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', s
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end $$;
revoke all on function m02_private.run_health_check() from public, anon, authenticated;

-- 023/030: ringkasan harian ke `telegram-bot?digest=1` — ralat tidak lagi ditelan.
create or replace function m02_private.run_digest() returns void
language plpgsql security definer set search_path = '' as $$
declare s text;
begin
  s := m02_private.require_cron_secret();
  perform net.http_post(
    url := 'https://qrftnqmxclkhqossmtxs.supabase.co/functions/v1/telegram-bot?digest=1',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', s),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end $$;
revoke all on function m02_private.run_digest() from public, anon, authenticated;
