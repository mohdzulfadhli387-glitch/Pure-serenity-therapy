-- 034_token_storage_headers.sql (22 Dis 2026) - pusingan 6
-- VS-03: had kadar pra-badan upload-proof TIDAK lagi menggunakan header IP pelanggan.
-- Kunci: hash rujukan tempahan (10/jam) + had global (150/jam), disemak sebelum badan dibaca.
drop function if exists public.claim_proof_slot(text);
create function public.claim_proof_slot(p_ref text)
returns boolean language sql volatile security definer set search_path = '' as $$
  select m02_private.rate_hit('proof_pre_ref', encode(sha256(convert_to(coalesce(p_ref,''), 'UTF8')), 'hex'), 10, interval '1 hour')
     and m02_private.rate_hit('proof_pre_all', 'all', 150, interval '1 hour');
$$;
revoke all on function public.claim_proof_slot(text) from anon, authenticated, public;
grant execute on function public.claim_proof_slot(text) to service_role;
