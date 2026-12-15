-- 027: pelanggan muat naik bukti bayaran terus dari halaman (tanpa WhatsApp).
-- Baldi payment-proofs kekal peribadi; anon hanya boleh MUAT NAIK fail bernama UUID (jpg/png/webp/pdf),
-- dihadkan 40 fail sejam. Baca hanya admin. Tiada padam untuk anon.
-- Bukti dikaitkan dengan tempahan melalui RPC attach_proof (semak ref + telefon, had kadar).

create or replace function public.proof_upload_allowed() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select count(*) from storage.objects
           where bucket_id = 'payment-proofs' and created_at > now() - interval '1 hour') < 40;
$$;
revoke all on function public.proof_upload_allowed() from public, authenticated;
grant execute on function public.proof_upload_allowed() to anon;

drop policy if exists "anon muat naik bukti" on storage.objects;
create policy "anon muat naik bukti" on storage.objects for insert to anon
  with check (bucket_id = 'payment-proofs'
              and name ~ '^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$'
              and public.proof_upload_allowed());

create or replace function public.attach_proof(p_ref text, p_phone text, p_path text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bookings; n int;
begin
  if coalesce(p_ref, '') !~ '^PST-[A-HJ-NP-Z2-9]{5}$'
     or char_length(coalesce(p_phone, '')) not between 6 and 30
     or coalesce(p_path, '') !~ '^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$' then
    return jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  if not (m02_private.rate_hit('proof_ref', p_ref, 6, interval '1 hour') and m02_private.rate_hit('proof_all', 'all', 100, interval '1 hour')) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited'); end if;
  select * into b from public.bookings
   where ref = p_ref and booking_status in ('pending_payment', 'expired', 'confirmed')
     and m02_private.phone_key(phone) = m02_private.phone_key(p_phone);
  if b.id is null then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'payment-proofs' and o.name = p_path) then
    return jsonb_build_object('ok', false, 'code', 'file_missing'); end if;
  if b.proof_path is distinct from p_path then
    update public.bookings set proof_path = p_path where id = b.id;
    delete from m02_private.payment_claims where booking_id = b.id;
  end if;
  insert into m02_private.payment_claims(booking_id) values (b.id) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 1 then
    begin
      perform net.http_post(url := 'https://qrftnqmxclkhqossmtxs.supabase.co/functions/v1/notify-admin',
        headers := '{"Content-Type":"application/json"}'::jsonb,
        body := jsonb_build_object('booking_id', b.id, 'kind', 'paid'), timeout_milliseconds := 15000);
    exception when others then null;
    end;
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.attach_proof(text, text, text) from public;
grant execute on function public.attach_proof(text, text, text) to anon, authenticated;
