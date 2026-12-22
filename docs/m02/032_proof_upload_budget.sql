-- 032_proof_upload_budget.sql (22 Dis 2026) - pusingan 3
-- VS-02: muat naik resit hanya melalui Edge Function upload-proof (service role);
--        anon tiada lagi polisi INSERT pada bucket payment-proofs; attach_proof service_role sahaja.
-- VS-04: bajet global Mapbox (bukan ikut IP) - 30/minit dan 400/hari untuk semua pelawat.

create or replace function public.proof_upload_check(p_ref text, p_phone text, p_token text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(p_ref,'') ~ '^PST-[A-HJ-NP-Z2-9]{5}$'
     and char_length(coalesce(p_phone,'')) between 6 and 30
     and exists (
       select 1 from public.bookings b
        where b.ref = p_ref
          and b.booking_status in ('pending_payment', 'expired', 'confirmed')
          and b.access_token = coalesce(p_token, '')
          and m02_private.phone_key(b.phone) = m02_private.phone_key(p_phone));
$$;
revoke all on function public.proof_upload_check(text, text, text) from anon, authenticated, public;
grant execute on function public.proof_upload_check(text, text, text) to service_role;

create or replace function public.claim_quote_budget()
returns boolean language sql volatile security definer set search_path = '' as $$
  select m02_private.rate_hit('quote_global_min', 'all', 30, interval '1 minute')
     and m02_private.rate_hit('quote_global_day', 'all', 400, interval '1 day');
$$;
revoke all on function public.claim_quote_budget() from anon, authenticated, public;
grant execute on function public.claim_quote_budget() to service_role;

drop policy if exists "anon muat naik bukti" on storage.objects;
revoke execute on function public.attach_proof(text, text, text, text) from anon, authenticated;
