#!/bin/bash
# $1=idx $2=start_local $3=service  -> hasil create_booking (kod sahaja)
i=$1; sl=$2; sv=${3:-p1}
ph=$(printf "01%08d" $((40000000 + $1 + RANDOM)))
ref="PST-$(tr -dc 'A-HJ-NP-Z2-9' </dev/urandom | head -c5)"
addr="Jalan Ujian $i Teluk Panglima Garang"
psql -d t -X -q -At <<SQL 2>&1 | tail -1
select set_config('role','service_role',false) is not null;
set role service_role;
select (public.record_travel_quote(encode(sha256(convert_to(lower(regexp_replace(btrim('$addr'),'\s+',' ','g')),'UTF8')),'hex'),3.0,101.4,8.2,15,'exact','iphash$i')->>'quote_id') as q \gset
reset role;
set role anon;
select coalesce(public.create_booking(jsonb_build_object('name','Ujian','phone','$ph','address','$addr','service_code','$sv','start_local','$sl','ref','$ref','idempotency_key',gen_random_uuid(),'quote_id',:'q','terms_version','v1'))->>'code','OK');
SQL
