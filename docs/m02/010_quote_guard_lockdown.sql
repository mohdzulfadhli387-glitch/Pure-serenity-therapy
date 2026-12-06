-- Dieksport daripada migrasi live `m02_010_quote_guard_lockdown` (20261204152935).
revoke all on function public.claim_quote_slot(text) from public, anon, authenticated;
grant execute on function public.claim_quote_slot(text) to service_role;
