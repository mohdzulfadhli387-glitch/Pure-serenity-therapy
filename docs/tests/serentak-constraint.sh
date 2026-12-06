#!/bin/bash
ph=$(printf "01%08d" $((30000000 + $1)))
ref="PST-$(tr -dc 'A-HJ-NP-Z2-9' </dev/urandom | head -c5)"
out=$(psql -d t -X -q -At -c "select set_config('m02.rpc','1',false); insert into public.bookings(name,phone,address,km,service,booking_date,booking_time,price,travel,deposit,status,ref,start_ts,end_ts,block_end_ts,booking_status,payment_status,deposit_disposition,start_at,end_at,engine_version) values ('Ujian','$ph','x',3,'Santai Murni (60 min)','2027-02-01','10:00',70,'0',30,'Menunggu deposit','$ref','2027-02-01 10:00+08','2027-02-01 11:00+08','2027-02-01 11:45+08','pending_payment','unpaid','none','2027-02-01 10:00','2027-02-01 11:00',1);" 2>&1)
if echo "$out" | grep -q "ERROR"; then echo "DITOLAK: $(echo "$out"|grep ERROR|head -1|sed 's/ERROR:  //')"; else echo OK; fi
