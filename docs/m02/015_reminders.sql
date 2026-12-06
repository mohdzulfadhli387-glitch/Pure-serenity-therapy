-- Fasa 5a: peringatan H-1 (manual melalui WhatsApp wa.me, tanpa API).
-- Andaian: tiada penghantaran automatik; admin tekan pautan WhatsApp lalu tandakan "dihantar".
-- Jadual berasingan supaya row_version tempahan tidak berubah. Alamat sengaja TIDAK dipulangkan.
create table if not exists public.booking_reminders (
  booking_id bigint primary key references public.bookings(id),
  sent_at timestamptz not null default now(),
  sent_by uuid
);
alter table public.booking_reminders enable row level security;
alter table public.booking_reminders force row level security;
revoke all on public.booking_reminders from anon, authenticated;

create or replace function public.admin_due_reminders() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'tidak dibenarkan' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', b.id, 'ref', b.ref, 'name', b.name, 'phone', b.phone,
             'start_ts', b.start_ts, 'service', b.service, 'reminded', r.booking_id is not null) order by b.start_ts)
    from public.bookings b left join public.booking_reminders r on r.booking_id = b.id
    where b.booking_status = 'confirmed' and b.start_ts > now() and b.start_ts <= now() + interval '36 hours'), '[]'::jsonb);
end $$;

create or replace function public.admin_mark_reminded(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'tidak dibenarkan' using errcode = '42501'; end if;
  if not exists (select 1 from public.bookings where id = p_id and booking_status = 'confirmed') then
    return jsonb_build_object('ok', false, 'code', 'invalid_state');
  end if;
  insert into public.booking_reminders(booking_id, sent_by) values (p_id, auth.uid()) on conflict do nothing;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.admin_due_reminders() from public, anon, authenticated;
revoke all on function public.admin_mark_reminded(bigint) from public, anon, authenticated;
grant execute on function public.admin_due_reminders() to authenticated;
grant execute on function public.admin_mark_reminded(bigint) to authenticated;
