#!/bin/bash
# $1=phone-suffix $2=time -> hasil
ph=$(printf "01%08d" $((20000000 + $1)))
ref="PST-$(tr -dc 'A-HJ-NP-Z2-9' </dev/urandom | head -c5)"
out=$(psql -d t -X -q -At -c "set role anon; insert into public.bookings(name,phone,address,km,service,booking_date,booking_time,price,travel,deposit,status,ref) values ('Ujian','$ph','alamat ujian',3,'Santai Murni (60 min)','2027-01-15','$2',70,'0',30,'Menunggu deposit','$ref');" 2>&1)
if [ -z "$out" ] || [[ "$out" == INSERT* ]]; then echo "$2 OK"; else echo "$2 DITOLAK ($(echo "$out"|head -1|sed 's/ERROR:  //'))"; fi
