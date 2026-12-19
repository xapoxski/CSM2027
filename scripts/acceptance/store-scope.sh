#!/bin/bash
# Rettigheder pr. butik: "Kun egen butiks sager" skjuler og beskytter andre butikkers sager.
: "${CSM_ADMIN_PASSWORD:=Admin1234}"; : "${CSM_PSQL:=docker compose -f docker-compose.local.yml exec -T db psql -U servicepartner servicepartner -tAc}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/ss_s.cj; T=/tmp/ss_t.cj; F=/tmp/ss_f.cj; rm -f $S $T $F; pass=0; failn=0
PSQL="$CSM_PSQL"
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
code(){ local c=$1; shift; curl -s -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' -b $c "$@"; }
curl -s -c $S -H 'Content-Type: application/json' -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
SUF=$RANDOM
[ -n "$CSM_UPLOAD_DIR" ] && echo "PROBE-$SUF" > "$CSM_UPLOAD_DIR/.probe"
WA=7; SA=$($PSQL "select store_id from warehouses where id=$WA")   # egen butik
WB=3; SB=$($PSQL "select store_id from warehouses where id=$WB")   # anden butik
new_case(){ code $S -X POST $B/api/activities -d "{\"task\":\"Butikstest $1\",\"intake_source\":\"Walk-in\",\"customer_name_snapshot\":\"Butik $1 $SUF\",\"product\":\"iPhone\",\"serial_number\":\"BT$1$SUF\",\"store_id\":$2}" >/dev/null; jq .id /tmp/body; }
CA=$(new_case A $SA); CB=$(new_case B $SB); CN=$(new_case N null); CM=$(new_case M $SB)
$PSQL "update activities set store_id=NULL,intake_store_id=NULL where id=$CN" >/dev/null
ok "testsager oprettet" '[ -n "$CA" ] && [ "$CA" != null ] && [ "$CB" != null ] && [ "$CN" != null ] && [ "$CM" != null ]' "$CA $CB $CN $CM"

r=$(code $S -X POST $B/api/users -d "{\"name\":\"Uden Butik\",\"email\":\"ub$SUF@t.dk\",\"username\":\"ub$SUF\",\"password\":\"Test12345678\",\"role\":\"agent\",\"store_scoped\":true}"); ok "kun-egen-butik kræver en butik" '[ "$r" = 400 ]' "$(cat /tmp/body)"
r=$(code $S -X POST $B/api/users -d "{\"name\":\"Bente Butik\",\"email\":\"bb$SUF@t.dk\",\"username\":\"bb$SUF\",\"password\":\"Test12345678\",\"role\":\"agent\",\"store_id\":$SA,\"store_scoped\":true}"); U=$(jq .id /tmp/body)
ok "butiksbegrænset medarbejder oprettet" '[ "$r" = 201 ] && [ "$(jq .store_scoped /tmp/body)" = true ]' "$(cat /tmp/body)"
code $S -X POST $B/api/users -d "{\"name\":\"Frede Fri\",\"email\":\"ff$SUF@t.dk\",\"username\":\"ff$SUF\",\"password\":\"Test12345678\",\"role\":\"agent\",\"store_id\":$SA}" >/dev/null
$PSQL "update activities set assigned_to=$U where id=$CM" >/dev/null
curl -s -c $T -H 'Content-Type: application/json' -X POST $B/api/login -d "{\"login\":\"bb$SUF\",\"password\":\"Test12345678\"}" >/dev/null
curl -s -c $F -H 'Content-Type: application/json' -X POST $B/api/login -d "{\"login\":\"ff$SUF\",\"password\":\"Test12345678\"}" >/dev/null

ids(){ curl -s -b $1 "$B/api/activities?closed_state=all&include_old=true&search=$SUF&page_size=250" | jq -c '[.[].id]'; }
L=$(ids $T); has(){ echo "$1" | jq -e "index($2) != null" >/dev/null; }
ok "liste: egen butik vises" 'has "$L" $CA' "$L"
ok "liste: sag uden butik vises" 'has "$L" $CN' "$L"
ok "liste: egen ansvarlig sag i anden butik vises" 'has "$L" $CM' "$L"
ok "liste: anden butiks sag skjules" '! has "$L" $CB' "$L"
L=$(ids $F); ok "medarbejder uden begrænsning ser alle fire" 'has "$L" $CB && has "$L" $CA' "$L"
r=$(code $T $B/api/activities/$CB); ok "åbn anden butiks sag -> 404" '[ "$r" = 404 ]' "$r"
r=$(code $T $B/api/activities/$CA); ok "åbn egen sag -> 200" '[ "$r" = 200 ]' "$r"
r=$(code $T -X PATCH $B/api/activities/$CB -d '{"task":"hack"}'); ok "ret anden butiks sag -> 404" '[ "$r" = 404 ] && [ "$($PSQL "select task from activities where id=$CB")" = "Butikstest B" ]' "$r"
r=$(code $T -X POST $B/api/activities/$CB/status -d '{"status":"Under diagnose"}'); ok "statusskift på anden butiks sag -> 404" '[ "$r" = 404 ]' "$r"
r=$(curl -s -o /dev/null -w '%{http_code}' -b $T $B/api/activities/$CB/report.pdf); ok "servicerapport for anden butiks sag -> 404" '[ "$r" = 404 ]' "$r"
PB=$($PSQL "insert into parts(activity_id,part_number,description,status,order_number) values($CB,'X$SUF','Testdel','Bestilt','RB-SS-$SUF') returning id" | head -1)
r=$(code $T -X POST $B/api/parts/$PB/action -d '{"action":"cancel"}'); ok "reservedel på anden butiks sag -> 404" '[ "$r" = 404 ] && [ "$($PSQL "select status from parts where id=$PB")" = Bestilt ]' "$r"
r=$(code $F -X POST $B/api/parts/$PB/action -d '{"action":"cancel"}'); ok "frit stillet medarbejder kan håndtere delen" '[ "$r" = 200 ]' "$(cat /tmp/body)"
h=$(curl -s -b $T "$B/api/history?search=$SUF" | jq -c '[.items[].id]'); ok "historik skjuler anden butik" '! has "$h" $CB && has "$h" $CA' "$h"
o=$(curl -s -b $T "$B/api/overview?closed_state=all&search=$SUF" | jq -c '[.items[].id]'); ok "sagsoversigt skjuler anden butik" '! has "$o" $CB && has "$o" $CA' "$o"
dT=$(curl -s -b $T $B/api/dashboard | jq .counts.open); dS=$(curl -s -b $S $B/api/dashboard | jq .counts.open)
ok "overblik tæller kun synlige sager" '[ "$dT" -lt "$dS" ]' "$dT/$dS"
r=$(code $T -X POST $B/api/logistics/close-scan/prepare -d "{\"activity_id\":$CB,\"serial\":\"BTB$SUF\"}"); ok "luk-sager-scanner afviser anden butiks sag" '[ "$r" = 404 ]' "$r"
r=$(curl -s -o /tmp/pdf -w '%{http_code}' -b $T "$B/api/reports/activities.pdf"); ok "rapport virker for butiksbegrænset" '[ "$r" = 200 ] && head -c4 /tmp/pdf | grep -q %PDF' "$r"
r=$(code $T -X POST $B/api/activities -d "{\"task\":\"Ny i egen\",\"intake_source\":\"Walk-in\",\"customer_name_snapshot\":\"Ny $SUF\",\"product\":\"iPad\",\"store_id\":$SB}"); NEW=$(jq .id /tmp/body)
ok "ny sag lægges altid i egen butik" '[ "$r" = 201 ] && [ "$($PSQL "select store_id from activities where id=$NEW")" = "$SA" ]' "$(cat /tmp/body)"
d=$(curl -s -b $T "$B/api/activities-serial-check?serial=BTB$SUF"); ok "dubletadvarsel: anden butiks sag uden nr. og kundedata" '[ "$(echo $d | jq ".open[0].other_store")" = true ] && [ "$(echo $d | jq ".open[0].id")" = null ] && [ "$(echo $d | jq ".open[0]|has(\"customer_name\")")" = false ]' "$d"
d=$(curl -s -b $F "$B/api/activities-serial-check?serial=BTB$SUF"); ok "dubletadvarsel: frit stillet ser sagsnummer" '[ "$(echo $d | jq ".open[0].id")" = "$CB" ]' "$d"
r=$(curl -s -b $T "$B/uploads/.probe"); ok "/uploads udleverer ikke filer direkte" '! echo "$r" | grep -q "PROBE-$SUF"' "$r"
r=$(code $S -X PATCH $B/api/users/$U -d '{"store_scoped":false}'); ok "admin fjerner begrænsningen" '[ "$r" = 200 ] && [ "$(jq .store_scoped /tmp/body)" = false ]' "$(cat /tmp/body)"
r=$(code $T $B/api/activities/$CB); ok "derefter kan sagen åbnes" '[ "$r" = 200 ]' "$r"
ADM_STORE=$($PSQL "select coalesce(store_id::text,'NULL') from users where username='admin'")
$PSQL "update users set store_scoped=true,store_id=$SB where username='admin'" >/dev/null
r=$(code $S $B/api/activities/$CA); ok "administrator er aldrig begrænset" '[ "$r" = 200 ]' "$r"
$PSQL "update users set store_scoped=false,store_id=$ADM_STORE where username='admin'" >/dev/null
echo "RESULTAT: $pass OK, $failn fejl"
