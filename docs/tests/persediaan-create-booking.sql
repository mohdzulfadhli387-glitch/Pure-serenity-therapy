update public.business_settings set engine_enabled = true;
insert into public.opening_hours(weekday,open_time,close_time) select d,'09:00','21:00' from generate_series(0,6) d;
insert into public.policy_versions(version, body) values ('v1','ujian') on conflict do nothing;
insert into public.admin_users(user_id) values ('11111111-1111-1111-1111-111111111111') on conflict do nothing;
