-- Fasa 1b: (1) polisi pembatalan 24 jam dikuatkuasakan automatik; (2) tempahan luput dilepaskan tiap 5 minit.
-- Andaian: ambang 24 jam tetap; pembatalan "customer" >=24j sebelum mula = deposit dipulangkan (refund_due),
-- <24j = hangus. Budi bicara admin kekal melalui "Kami batal" (business) dan admin_refund 'decide'.
create or replace function public.admin_cancel(p_id bigint, p_by text, p_reason text, p_forfeit boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bookings; ev text; forfeit boolean := p_forfeit;
begin
  if not public.is_admin() then raise exception 'tidak dibenarkan' using errcode = '42501'; end if;
  if p_by not in ('customer', 'admin', 'business') then return jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  perform m02_private.lock_schedule();
  select * into b from public.bookings where id = p_id for update;
  if b.id is null then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if b.booking_status = 'pending_payment' then ev := 'cancelled_before_payment';
  elsif b.booking_status = 'confirmed' then
    if char_length(btrim(coalesce(p_reason, ''))) < 3 then return jsonb_build_object('ok', false, 'code', 'reason_required'); end if;
    if p_by = 'customer' and b.start_ts is not null then
      forfeit := (b.start_ts - now()) < interval '24 hours';
    end if;
    if p_by = 'customer' and forfeit then
      if b.terms_version is null and char_length(btrim(p_reason)) < 10 then return jsonb_build_object('ok', false, 'code', 'reason_required'); end if;
      ev := 'cancelled_by_customer';
    else ev := 'cancelled_by_business'; end if;
  else return jsonb_build_object('ok', false, 'code', 'invalid_state'); end if;
  perform set_config('m02.event', ev, true); perform set_config('m02.reason', left(coalesce(p_reason, ''), 300), true);
  update public.bookings set booking_status = 'cancelled', cancelled_at = now(), cancelled_by = p_by,
    payment_status = case ev when 'cancelled_before_payment' then 'unpaid' else 'paid' end,
    deposit_disposition = case ev when 'cancelled_before_payment' then 'none' when 'cancelled_by_customer' then 'forfeited' else 'refund_due' end
  where id = p_id;
  perform set_config('m02.event', '', true); perform set_config('m02.reason', '', true);
  return jsonb_build_object('ok', true, 'event', ev, 'forfeited', ev = 'cancelled_by_customer');
end $$;
revoke all on function public.admin_cancel(bigint, text, text, boolean) from public, anon;
grant execute on function public.admin_cancel(bigint, text, text, boolean) to authenticated;

create or replace function m02_private.expire_holds_job() returns int
language plpgsql set search_path = '' as $$
declare n int;
begin
  perform m02_private.lock_schedule();
  n := m02_private.expire_stale();
  return n;
end $$;
revoke all on function m02_private.expire_holds_job() from public, anon, authenticated;

select cron.schedule('pst-expire-holds', '*/5 * * * *', 'select m02_private.expire_holds_job()');
