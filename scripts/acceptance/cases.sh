#!/bin/bash
: "${CSM_ADMIN_PASSWORD:=Admin1234}"; : "${CSM_PSQL:=docker compose -f docker-compose.local.yml exec -T db psql -U servicepartner servicepartner -tAc}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/s.cj; rm -f $S; pass=0; failn=0
PSQL="$CSM_PSQL"
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
code(){ curl -s -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' -b $S "$@"; }
curl -s -c $S -H 'Content-Type: application/json' -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
SER="DUP-$RANDOM-XYZ"
code -X POST $B/api/activities -d "{\"task\":\"Dublet test\",\"intake_source\":\"Walk-in\",\"customer_name_snapshot\":\"Dublet Kunde\",\"product\":\"iPad\",\"serial_number\":\"$SER\"}" >/dev/null; A=$(jq .id /tmp/body)
d=$(curl -s -b $S "$B/api/activities-serial-check?serial=$(echo $SER | tr 'A-Z' 'a-z' | tr -d '-')"); ok "dublet fundet (case/bindestreger ignoreret)" '[ "$(echo $d | jq "[.open[]|select(.id==$A)]|length")" = 1 ]' "$d"
d=$(curl -s -b $S "$B/api/activities-serial-check?serial=abc"); ok "kort serienr. ignoreres" '[ "$(echo $d | jq ".open|length")" = 0 ]' "$d"
# samtidig redigering
U=$(curl -s -b $S $B/api/activities/$A | jq -r .updated_at)
r=$(code -X PATCH $B/api/activities/$A -d "{\"product\":\"iPad Air\",\"expected_updated_at\":\"$U\"}"); ok "gem med korrekt version" '[ "$r" = 200 ]' "$(cat /tmp/body)"
r=$(code -X PATCH $B/api/activities/$A -d "{\"product\":\"iPad Pro\",\"expected_updated_at\":\"$U\"}"); ok "gem med forældet version -> 409" '[ "$r" = 409 ]' "$(cat /tmp/body)"
ok "produkt ikke overskrevet" '[ "$($PSQL "select product from activities where id=$A")" = "iPad Air" ]' ""
r=$(code -X PATCH $B/api/activities/$A -d '{"product":"iPad Mini"}'); ok "gem uden version virker stadig (bagudkompatibel)" '[ "$r" = 200 ]' "$(cat /tmp/body)"
# dokumentsletning
echo "hej" > /tmp/testdoc.txt
r=$(curl -s -o /tmp/body -w '%{http_code}' -b $S -F "files=@/tmp/testdoc.txt;type=text/plain" $B/api/activities/$A/documents); ok "upload dokument" '[ "$r" = 201 ] || [ "$r" = 200 ]' "$(cat /tmp/body)"
D=$($PSQL "select max(id) from documents where activity_id=$A")
r=$(code -X DELETE $B/api/documents/$D); ok "slet dokument" '[ "$r" = 204 ]' "$r"
ok "hændelse 'Dokument slettet' i historik" '[ "$($PSQL "select count(*) from activity_events where activity_id=$A and title like '"'"'Dokument slettet%'"'"'")" = 1 ]' ""
r=$(code -X DELETE $B/api/documents/abc); ok "ugyldigt id tåles" '[ "$r" = 204 ]' "$r"
echo "RESULTAT: $pass OK, $failn fejl"
