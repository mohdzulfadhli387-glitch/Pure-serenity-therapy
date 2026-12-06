#!/bin/bash
# usage: conc.sh <date> <idx> <hh:mm> -> prints OK or ERR msg
d=$1; i=$2; t=$3
ph=$(printf "01%08d" $((10000000 + RANDOM*1000 + i)))
ref="PST-$(tr -dc 'A-HJ-NP-Z2-9' </dev/urandom | head -c5)"
out=$(psql -d t -X -q -At -c "set role anon; insert into public.bookings(name,phone,address,km,service,booking_date,booking_time,price,travel,deposit,status,ref) values ('Ujian','$ph','alamat ujian',3,'Santai Murni (60 min)','$d','$t',70,'0',30,'Menunggu deposit','$ref');" 2>&1)
if [ -z "$out" ] || [[ "$out" == INSERT* ]]; then echo OK; else echo "ERR: $(echo "$out"|head -1)"; fi
