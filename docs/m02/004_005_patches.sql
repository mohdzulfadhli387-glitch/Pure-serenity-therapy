-- 004: harden trigger function search_path; set private origin (keep private; remove originLatLon from config.js at cutover)
alter function public.booking_events_immutable() set search_path='';
update m02_private.site_origin set lat=2.923650, lon=101.442994;
-- 005: admin_ack_finding(bigint,text) — applied via migration m02_005_admin_ack_finding (admin only, note >= 3 chars)
-- Rollback (engine off, legacy flow restored): select public.admin_set_engine(false);
