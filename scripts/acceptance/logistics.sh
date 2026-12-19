#!/bin/bash
: "${CSM_ADMIN_PASSWORD:=Admin1234}"; : "${CSM_PSQL:=docker compose -f docker-compose.local.yml exec -T db psql -U servicepartner servicepartner -tAc}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/s.cj; rm -f $S; pass=0; failn=0
PSQL="$CSM_PSQL"
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
code(){ curl -s -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' -b $S "$@"; }
curl -s -c $S -H 'Content-Type: application/json' -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
STORE=$($PSQL "select id from stores order by id limit 1")
mk(){ code -X POST $B/api/activities -d "{\"task\":\"Testfejl $1\",\"intake_source\":\"Walk-in\",\"customer_name_snapshot\":\"Scan Kunde $1\",\"product\":\"iPhone 13\",\"vendor\":\"Apple\",\"serial_number\":\"$2\",\"store_id\":$STORE}" >/dev/null; jq .id /tmp/body; }
A1=$(mk 1 "SER-AAA-111"); A2=$(mk 2 ""); A3=$(mk 3 "SER-CCC-333")
ok "testsager oprettet ($A1,$A2,$A3)" '[ "$A1" != null ] && [ "$A3" != null ]' "$(cat /tmp/body)"
r=$(code -X POST $B/api/logistics/close-scan/prepare -d '{"activity_id":"999999","serial":"x"}'); ok "ukendt sag -> 404" '[ "$r" = 404 ]' "$r"
r=$(code -X POST $B/api/logistics/close-scan/prepare -d "{\"activity_id\":\"$A1\",\"serial\":\"\"}"); ok "serienr. påkrævet" '[ "$r" = 400 ]' "$r"
r=$(code -X POST $B/api/logistics/close-scan/prepare -d "{\"activity_id\":\"$A1\",\"serial\":\"ANDET-999\"}"); ok "forkert serienr. kræver bekræftelse" '[ "$r" = 409 ] && grep -q need_confirm /tmp/body' "$(cat /tmp/body)"
ok "serienr. uændret efter afvisning" '[ "$($PSQL "select serial_number from activities where id=$A1")" = SER-AAA-111 ]' ""
r=$(code -X POST $B/api/logistics/close-scan/prepare -d "{\"activity_id\":\"#$A1\",\"serial\":\"ser aaa 111\"}"); ok "match ignorerer mellemrum/store bogstaver og #" '[ "$r" = 200 ]' "$(cat /tmp/body)"
Q=$(jq -r .activity.queue /tmp/body); P=$(jq -r .activity.priority /tmp/body)
r=$(code -X POST $B/api/activities/$A1/status -d "{\"status\":\"Afsluttet\",\"close_code\":\"Repareret\",\"queue\":\"$Q\",\"priority\":\"$P\",\"note\":\"Lukket via scanning\"}"); ok "luk via statusendepunkt" '[ "$r" = 204 ]' "$(cat /tmp/body)"
ok "sag lukket med kode" '[ "$($PSQL "select closed::text||close_code from activities where id=$A1")" = trueRepareret ]' ""
r=$(code -X POST $B/api/logistics/close-scan/prepare -d "{\"activity_id\":\"$A1\",\"serial\":\"SER-AAA-111\"}"); ok "allerede lukket -> 409" '[ "$r" = 409 ]' "$(cat /tmp/body)"
r=$(code -X POST $B/api/logistics/close-scan/prepare -d "{\"activity_id\":\"$A2\",\"serial\":\"NYT-222\"}"); ok "tomt serienr. registreres" '[ "$r" = 200 ] && [ "$($PSQL "select serial_number from activities where id=$A2")" = NYT-222 ]' "$(cat /tmp/body)"
r=$(code -X POST $B/api/logistics/close-scan/prepare -d "{\"activity_id\":\"$A3\",\"serial\":\"OMBYT-444\",\"confirm_new_serial\":true}"); ok "ombytning bekræftet -> nyt serienr. + hændelse" '[ "$r" = 200 ] && [ "$($PSQL "select count(*) from activity_events where activity_id=$A3 and title like '"'"'%ombytning%'"'"'")" = 1 ]' "$(cat /tmp/body)"
# blokering: sendt prisoverslag
$PSQL "insert into quotes(activity_id,title,status) values($A2,'Test','Sendt')" >/dev/null
r=$(code -X POST $B/api/logistics/close-scan/prepare -d "{\"activity_id\":\"$A2\",\"serial\":\"NYT-222\"}"); ok "ubesvaret prisoverslag blokerer" '[ "$r" = 409 ] && grep -q prisoverslag /tmp/body' "$(cat /tmp/body)"
# forsendelser
code -X POST $B/api/activities/$A3/shipments -d '{"carrier":"PostNord","tracking_number":"00257059831 947 985 6 62","recipient_name":"Scan Kunde 3","postal_code":"3400","package_count":2}' >/dev/null; SH=$(jq .id /tmp/body)
r=$(code -X POST $B/api/shipments/$SH/action -d '{"status":"Afsendt"}'); ok "forsendelse afsendt" '[ "$r" = 200 ]' "$(cat /tmp/body)"
d=$(curl -s -b $S "$B/api/logistics/shipments?store_id=$STORE&date=$(TZ=Europe/Copenhagen date +%F)&direction=Udg%C3%A5ende"); ok "dagens forsendelser fra butik" '[ "$(echo $d | jq "[.rows[]|select(.id==$SH)]|length")" = 1 ]' "$d"
d=$(curl -s -b $S "$B/api/logistics/shipments?date=2001-01-01"); ok "anden dato tom" '[ "$(echo $d | jq ".rows|length")" = 0 ]' "$d"
d=$(curl -s -b $S "$B/api/logistics/shipments/search?q=00257059831947985662"); ok "søg tracking uden mellemrum" '[ "$(echo $d | jq "[.[]|select(.id==$SH)]|length")" = 1 ]' "$d"
d=$(curl -s -b $S "$B/api/logistics/shipments/search?q=%23$A3"); ok "søg #sagsnr" '[ "$(echo $d | jq "[.[]|select(.id==$SH)]|length")" = 1 ]' "$d"
r=$(curl -s -o /tmp/day.pdf -w '%{http_code}' -b $S "$B/api/logistics/shipments/day.pdf?store_id=$STORE"); ok "kvitterings-PDF" '[ "$r" = 200 ] && head -c4 /tmp/day.pdf | grep -q %PDF' "$r"
r=$(curl -s -o /dev/null -w '%{http_code}' "$B/api/logistics/shipments"); ok "kræver login" '[ "$r" = 401 ]' "$r"
r=$(curl -s -o /dev/null -w '%{http_code}' -b $S "$B/api/logistics/shipments?store_id=abc&date=';drop"); ok "ugyldige parametre tåles" '[ "$r" = 200 ]' "$r"
echo "RESULTAT: $pass OK, $failn fejl"
