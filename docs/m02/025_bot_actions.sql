-- STATUS: DRAF, BELUM DIAPPLY ke pangkalan data (menunggu persetujuan pemilik). Jangan apply tanpa kebenaran.
-- 025: tindakan admin melalui Telegram (bot). Dua langkah: prepare (pratonton + id sekali guna) kemudian execute (selepas admin tekan "Ya").
-- Hanya service_role (Edge Function telegram-bot, selepas mengesahkan chat admin). Tindakan dijalankan melalui fungsi admin SEDIA ADA
-- (mesin keadaan, polisi 24 jam, jejak audit) dengan mewakili akaun admin dalam satu transaksi. Tiada tindakan padam.
create table if not exists m02_private.bot_actions (
  id uuid primary key default gen_random_uuid(),
  action text not null check (action in ('sahkan', 'batal', 'kamibatal', 'selesai', 'tidakhadir')),
  booking_id bigint not null references public.bookings(id),
  arg text check (char_length(arg) <= 200),
  created_at timestamptz not null default now(),
  used_at timestamptz
);
alter table m02_private.bot_actions enable row level security;
revoke all on m02_private.bot_actions from anon, authenticated;

create or replace function public.bot_action_prepare(p_action text, p_ref text, p_arg text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bookings; ok boolean; v_id uuid; hrs numeric;
begin
  if p_action not in ('sahkan', 'batal', 'kamibatal', 'selesai', 'tidakhadir') then return jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  select * into b from public.bookings where ref = upper(coalesce(p_ref, ''));
  if b.id is null then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  ok := case p_action when 'sahkan' then b.booking_status in ('pending_payment', 'expired')
                      when 'batal' then b.booking_status in ('pending_payment', 'confirmed')
                      when 'kamibatal' then b.booking_status in ('pending_payment', 'confirmed')
                      else b.booking_status = 'confirmed' end;
  if not ok then return jsonb_build_object('ok', false, 'code', 'invalid_state', 'status', b.booking_status); end if;
  delete from m02_private.bot_actions where created_at < now() - interval '1 day';
  insert into m02_private.bot_actions(action, booking_id, arg) values (p_action, b.id, left(p_arg, 200)) returning id into v_id;
  hrs := case when b.start_ts is null then null else round(extract(epoch from (b.start_ts - now())) / 3600, 1) end;
  return jsonb_build_object('ok', true, 'id', v_id, 'action', p_action, 'ref', b.ref, 'service', b.service, 'date', b.booking_date, 'time', b.booking_time,
    'status', b.booking_status, 'deposit', coalesce(b.deposit_amount, b.deposit), 'hours_to_start', hrs);
end $$;

create or replace function public.bot_action_execute(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a m02_private.bot_actions; b public.bookings; uid uuid; r jsonb;
begin
  update m02_private.bot_actions set used_at = now()
   where id = p_id and used_at is null and created_at > now() - interval '10 minutes' returning * into a;
  if a.id is null then return jsonb_build_object('ok', false, 'code', 'expired_or_used'); end if;
  select * into b from public.bookings where id = a.booking_id;
  select user_id into uid from public.admin_users order by 1 limit 1;
  if uid is null then return jsonb_build_object('ok', false, 'code', 'no_admin'); end if;
  perform set_config('request.jwt.claim.sub', uid::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', uid, 'role', 'authenticated')::text, true);
  begin
    r := case a.action
      when 'sahkan' then public.admin_confirm_deposit(b.id, coalesce(b.deposit_amount, b.deposit), 'DuitNow', 'telegram', now(), 'Disahkan melalui Telegram')
      when 'batal' then public.admin_cancel(b.id, 'customer', coalesce(nullif(btrim(a.arg), ''), 'Pelanggan minta batal (melalui Telegram)'), false)
      when 'kamibatal' then public.admin_cancel(b.id, 'business', coalesce(nullif(btrim(a.arg), ''), 'Kami batal (melalui Telegram)'), false)
      when 'selesai' then public.admin_set_state(b.id, 'service_completed', null)
      when 'tidakhadir' then public.admin_set_state(b.id, 'no_show_recorded', coalesce(nullif(btrim(a.arg), ''), 'Tidak hadir (melalui Telegram)'))
    end;
  exception when others then
    return jsonb_build_object('ok', false, 'code', 'error');
  end;
  return coalesce(r, jsonb_build_object('ok', false, 'code', 'error')) || jsonb_build_object('action', a.action, 'ref', b.ref);
end $$;

revoke all on function public.bot_action_prepare(text, text, text), public.bot_action_execute(uuid) from public, anon, authenticated;
grant execute on function public.bot_action_prepare(text, text, text), public.bot_action_execute(uuid) to service_role;
