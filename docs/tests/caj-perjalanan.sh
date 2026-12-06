#!/bin/bash
# $1=idx $2=start_local $3=road_km -> kod|fee|jumlah
i=$1; sl=$2; km=$3
ph=$(printf "01%08d" $((50000000 + $1 + RANDOM)))
ref="PST-$(tr -dc 'A-HJ-NP-Z2-9' </dev/urandom | head -c5)"
addr="Jalan Kadar $i Teluk Panglima Garang"
psql -d t -X -q -At <<SQL 2>&1 | tail -1
set role service_role;
select (public.record_travel_quote(encode(sha256(convert_to(lower(regexp_replace(btrim('$addr'),'\s+',' ','g')),'UTF8')),'hex'),3.0,101.4,$km,15,'exact','ip$i')->>'quote_id') as q \gset
reset role;
set role anon;
select concat_ws('|', r->>'code', r->>'fee', r->>'total') from (select public.create_booking(jsonb_build_object('name','Ujian','phone','$ph','address','$addr','service_code','p1','start_local','$sl','ref','$ref','idempotency_key',gen_random_uuid(),'quote_id',:'q','terms_version','v1')) r) x;
SQL
