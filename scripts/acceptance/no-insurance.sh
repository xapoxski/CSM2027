#!/bin/bash
# Forsikring (AON/KF) er udfaset 21.12.2026: kan ikke vælges ved oprettelse, køerne er skjult.
: "${CSM_ADMIN_PASSWORD:=Admin1234}"; : "${CSM_PSQL:=docker compose -f docker-compose.local.yml exec -T db psql -U servicepartner servicepartner -tAc}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/ni.cj; rm -f $S
PSQL="$CSM_PSQL"
pass=0; failn=0
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
j(){ curl -s -H 'Content-Type: application/json' "$@"; }
code(){ curl -s -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' "$@"; }
j -c $S -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
L=$(j -b $S $B/api/lookups)
ok "AON/KF-kø kan ikke vælges" '[ "$(echo "$L" | jq "[.queues[]|select(.==\"AON\" or .==\"KF\")]|length")" = 0 ]' "$(echo "$L" | jq -c .queues)"
ok "team Forsikring kan ikke vælges" '[ "$(echo "$L" | jq "[.teams[]|select(.==\"Forsikring\")]|length")" = 0 ]' "$(echo "$L" | jq -c .teams)"
ok "kilder er kun Online kunde, Walk-in, Partner" '[ "$(echo "$L" | jq -c .intakeSources)" = "[\"Online kunde\",\"Walk-in\",\"Partner\"]" ]' "$(echo "$L" | jq -c .intakeSources)"
for src in AON KF; do r=$(code -b $S -X POST $B/api/activities -d "{\"intake_source\":\"$src\",\"task\":\"Test\"}"); ok "sag med kilde $src afvises" '[ "$r" = 400 ]' "$r $(cat /tmp/body)"; done
r=$(code -b $S -X POST $B/api/activities -d '{"intake_source":"Walk-in","task":"Almindelig sag"}'); ok "almindelig walk-in-sag oprettes stadig" '[ "$r" = 201 ] || [ "$r" = 200 ]' "$r $(cat /tmp/body)"
ok "AON/KF-køer er inaktive i stamdata" '[ "$($PSQL "select count(*) from master_data where category='"'"'queue'"'"' and code in ('"'"'AON'"'"','"'"'KF'"'"') and active")" = 0 ]' ""
echo "RESULTAT: $pass OK, $failn fejl"
