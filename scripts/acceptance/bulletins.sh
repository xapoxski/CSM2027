#!/bin/bash
: "${CSM_ADMIN_PASSWORD:=Admin1234}"; : "${CSM_PSQL:=docker compose -f docker-compose.local.yml exec -T db psql -U servicepartner servicepartner -tAc}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/s.cj; U=/tmp/u3.cj; rm -f $S $U; pass=0; failn=0
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
code(){ local c=$1; shift; curl -s -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' -b $c "$@"; }
curl -s -c $S -H 'Content-Type: application/json' -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
SUF=$RANDOM; code $S -X POST $B/api/users -d "{\"name\":\"Bente B\",\"email\":\"b$SUF@t.dk\",\"username\":\"b$SUF\",\"password\":\"Test12345678\",\"role\":\"employee\"}" >/dev/null
curl -s -c $U -H 'Content-Type: application/json' -X POST $B/api/login -d "{\"login\":\"b$SUF\",\"password\":\"Test12345678\"}" >/dev/null
r=$(code $U -X POST $B/api/bulletins -d '{"title":"x","body":"y"}'); ok "medarbejder kan IKKE oprette" '[ "$r" = 403 ]' "$r"
r=$(code $S -X POST $B/api/bulletins -d '{"title":"","body":"y"}'); ok "titel påkrævet" '[ "$r" = 400 ]' "$r"
r=$(code $S -X POST $B/api/bulletins -d '{"title":"Julelukning","body":"Butikkerne lukker kl. 14 den 24/12.","category":"Nyhed","pinned":true}'); ok "nyhed oprettet" '[ "$r" = 201 ]' "$(cat /tmp/body)"; N=$(jq .id /tmp/body)
r=$(code $S -X POST $B/api/bulletins -d '{"title":"iPhone 13: skærm flimrer efter skift","body":"Brug kun originale skærme med kalibrering.","category":"Servicebulletin","severity":"Vigtig","vendor":"Apple","product":"iPhone 13"}'); ok "servicebulletin oprettet" '[ "$r" = 201 ]' "$(cat /tmp/body)"; SB=$(jq .id /tmp/body)
r=$(code $S -X POST $B/api/bulletins -d '{"title":"Gammel","body":"x","valid_from":"2020-01-01","valid_to":"2020-02-01"}'); ok "udløbet opslag oprettet" '[ "$r" = 201 ]' ""; OLD=$(jq .id /tmp/body)
r=$(code $S -X POST $B/api/bulletins -d '{"title":"Fejl","body":"x","valid_from":"2026-02-01","valid_to":"2026-01-01"}'); ok "slutdato før start afvises" '[ "$r" = 400 ]' "$(cat /tmp/body)"
l=$(curl -s -b $U $B/api/bulletins); ok "medarbejder ser aktive (ikke udløbne)" '[ "$(echo $l | jq "[.[]|select(.id==$N or .id==$SB)]|length")" = 2 ] && [ "$(echo $l | jq "[.[]|select(.id==$OLD)]|length")" = 0 ]' "$l"
ok "fastgjort først" '[ "$(echo $l | jq ".[0].id")" = $N ]' "$(echo $l | jq '.[0].title')"
ok "ulæst" '[ "$(echo $l | jq ".[]|select(.id==$N)|.is_read")" = false ]' ""
code $U -X POST $B/api/bulletins/$N/read >/dev/null
ok "markeret læst" '[ "$(curl -s -b $U $B/api/bulletins | jq ".[]|select(.id==$N)|.is_read")" = true ]' ""
v=$(curl -s -b $U "$B/api/bulletins?vendor=Apple&product=Apple%20iPhone%2013%20Pro"); ok "filtrering på fabrikat/produkt" '[ "$(echo $v | jq "[.[]|select(.id==$SB)]|length")" = 1 ] && [ "$(echo $v | jq "[.[]|select(.id==$N)]|length")" = 0 ]' "$v"
v=$(curl -s -b $U "$B/api/bulletins?vendor=Samsung"); ok "andet fabrikat udelukker" '[ "$(echo $v | jq "[.[]|select(.id==$SB)]|length")" = 0 ]' "$v"
r=$(code $S -X PUT $B/api/bulletins/$SB -d '{"title":"iPhone 13: skærm flimrer","body":"Opdateret","category":"Servicebulletin","active":false,"vendor":"Apple"}'); ok "arkivér" '[ "$r" = 200 ]' "$(cat /tmp/body)"
ok "arkiveret skjult" '[ "$(curl -s -b $U $B/api/bulletins | jq "[.[]|select(.id==$SB)]|length")" = 0 ]' ""
ok "admin-liste viser læst-tæller" '[ "$(curl -s -b $S $B/api/bulletins/all | jq ".[]|select(.id==$N)|.read_count")" = 1 ]' ""
echo "RESULTAT: $pass OK, $failn fejl"
