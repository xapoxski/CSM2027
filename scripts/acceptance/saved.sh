#!/bin/bash
: "${CSM_ADMIN_PASSWORD:=Admin1234}"; : "${CSM_PSQL:=docker compose -f docker-compose.local.yml exec -T db psql -U servicepartner servicepartner -tAc}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/s.cj; U=/tmp/u5.cj; rm -f $S $U; pass=0; failn=0
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
code(){ local c=$1; shift; curl -s -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' -b $c "$@"; }
curl -s -c $S -H 'Content-Type: application/json' -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
SUF=$RANDOM; code $S -X POST $B/api/users -d "{\"name\":\"Søren S\",\"email\":\"s$SUF@t.dk\",\"username\":\"s$SUF\",\"password\":\"Test12345678\",\"role\":\"employee\"}" >/dev/null
curl -s -c $U -H 'Content-Type: application/json' -X POST $B/api/login -d "{\"login\":\"s$SUF\",\"password\":\"Test12345678\"}" >/dev/null
r=$(code $U -X POST $B/api/saved-searches -d '{"name":"","payload":{}}'); ok "navn påkrævet" '[ "$r" = 400 ]' "$r"
r=$(code $U -X POST $B/api/saved-searches -d '{"name":"Mine Apple","payload":{"search":"iphone","filters":{"vendor":"Apple","closed_state":"open"}}}'); ok "privat søgning gemt" '[ "$r" = 201 ]' "$(cat /tmp/body)"; P=$(jq .id /tmp/body)
r=$(code $S -X POST $B/api/saved-searches -d '{"name":"Alle kritiske","payload":{"filters":{"priority":"Kritisk"}},"shared":true}'); ok "delt søgning gemt" '[ "$r" = 201 ]' ""; D=$(jq .id /tmp/body)
l=$(curl -s -b $U $B/api/saved-searches); ok "medarbejder ser egen + delt" '[ "$(echo $l | jq "[.[]|select(.id==$P or .id==$D)]|length")" = 2 ]' "$l"
ok "payload bevaret" '[ "$(echo $l | jq -r ".[]|select(.id==$P)|.payload.filters.vendor")" = Apple ]' ""
l=$(curl -s -b $S $B/api/saved-searches); ok "admin ser IKKE andres private" '[ "$(echo $l | jq "[.[]|select(.id==$P)]|length")" = 0 ]' "$l"
r=$(code $U -X DELETE $B/api/saved-searches/$D); ok "kan IKKE slette andres" '[ "$r" = 404 ]' "$r"
r=$(code $U -X DELETE $B/api/saved-searches/$P); ok "slet egen" '[ "$r" = 204 ]' "$r"
echo "RESULTAT: $pass OK, $failn fejl"
