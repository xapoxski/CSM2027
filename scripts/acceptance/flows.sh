#!/bin/bash
: "${CSM_ADMIN_PASSWORD:=Admin1234}"; : "${CSM_PSQL:=docker compose -f docker-compose.local.yml exec -T db psql -U servicepartner servicepartner -tAc}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/s.cj; U=/tmp/u2.cj; rm -f $S $U; pass=0; failn=0
PSQL="$CSM_PSQL"
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
code(){ local c=$1; shift; curl -s -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' -b $c "$@"; }
curl -s -c $S -H 'Content-Type: application/json' -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
SUF=$RANDOM; code $S -X POST $B/api/users -d "{\"name\":\"Tekniker T\",\"email\":\"t$SUF@t.dk\",\"username\":\"t$SUF\",\"password\":\"Test12345678\",\"role\":\"employee\"}" >/dev/null
curl -s -c $U -H 'Content-Type: application/json' -X POST $B/api/login -d "{\"login\":\"t$SUF\",\"password\":\"Test12345678\"}" >/dev/null
l=$(curl -s -b $U $B/api/troubleshooting/flows); ok "eksempelflow findes" '[ "$(echo $l | jq "[.[]|select(.name==\"Telefonen tænder ikke\")]|length")" = 1 ]' "$l"
F=$(echo $l | jq '[.[]|select(.name=="Telefonen tænder ikke")][0].id')
f=$(curl -s -b $U $B/api/troubleshooting/flows/$F); ok "flow har 10 trin" '[ "$(echo $f | jq ".steps|length")" = 10 ]' ""
START=$(echo $f | jq .start_step_id); NEXT=$(echo $f | jq ".steps[]|select(.id==$START)|.yes_step_id"); RES=$(echo $f | jq ".steps[]|select(.id==$NEXT)|.yes_step_id")
r=$(code $U -X POST $B/api/troubleshooting/flows -d '{"name":"X","steps":[{"key":"a","title":"A","result":true}]}'); ok "tekniker kan IKKE oprette flow" '[ "$r" = 403 ]' "$r"
r=$(code $S -X POST $B/api/troubleshooting/flows -d '{"name":"Uden resultat","steps":[{"key":"a","title":"A","next":"b"},{"key":"b","title":"B","next":"a"}]}'); ok "flow uden resultat afvises" '[ "$r" = 400 ]' "$(cat /tmp/body)"
r=$(code $S -X POST $B/api/troubleshooting/flows -d '{"name":"Blindgyde","steps":[{"key":"a","title":"A"},{"key":"b","title":"B","result":true}]}'); ok "trin uden udgang afvises" '[ "$r" = 400 ]' "$(cat /tmp/body)"
r=$(code $S -X POST $B/api/troubleshooting/flows -d '{"name":"Forkert ref","steps":[{"key":"a","title":"A","yes":"zz"},{"key":"b","title":"B","result":true}]}'); ok "ukendt reference afvises" '[ "$r" = 400 ]' "$(cat /tmp/body)"
r=$(code $S -X POST $B/api/troubleshooting/flows -d '{"name":"Skærm sort","vendor":"Apple","start_key":"q","steps":[{"key":"q","title":"Lyd ved opkald?","yes":"r1","no":"r2"},{"key":"r1","title":"Resultat: Skærm","result":true},{"key":"r2","title":"Resultat: Bundkort","result":true}]}'); ok "admin opretter flow" '[ "$r" = 201 ]' "$(cat /tmp/body)"; F2=$(jq .id /tmp/body)
r=$(code $S -X PUT $B/api/troubleshooting/flows/$F2 -d '{"name":"Skærm sort v2","active":false,"start_key":"q","steps":[{"key":"q","title":"Lyd ved opkald?","yes":"r1","no":"r2"},{"key":"r1","title":"Resultat: Skærm","result":true},{"key":"r2","title":"Resultat: Bundkort","result":true}]}'); ok "rediger + deaktiver" '[ "$r" = 200 ]' "$(cat /tmp/body)"
ok "inaktivt flow skjult for teknikere" '[ "$(curl -s -b $U $B/api/troubleshooting/flows | jq "[.[]|select(.id==$F2)]|length")" = 0 ]' ""
code $S -X POST $B/api/activities -d '{"task":"Tænder ikke","intake_source":"Walk-in","customer_name_snapshot":"Flow Kunde","product":"iPhone 12"}' >/dev/null; A=$(jq .id /tmp/body)
r=$(code $U -X POST $B/api/troubleshooting/runs -d "{\"flow_id\":$F,\"activity_id\":$A,\"path\":[{\"step_id\":$START,\"answer\":\"Ja\"}]}"); ok "ufærdigt forløb afvises" '[ "$r" = 400 ]' "$(cat /tmp/body)"
r=$(code $U -X POST $B/api/troubleshooting/runs -d "{\"flow_id\":$F,\"activity_id\":$A,\"path\":[{\"step_id\":$START,\"answer\":\"Nej\"},{\"step_id\":$NEXT,\"answer\":\"Ja\"}]}"); ok "forløb der ikke passer til flowet afvises" '[ "$r" = 400 ]' "$(cat /tmp/body)"
r=$(code $U -X POST $B/api/troubleshooting/runs -d "{\"flow_id\":$F,\"activity_id\":$A,\"path\":[{\"step_id\":$START,\"answer\":\"Ja\"},{\"step_id\":$NEXT,\"answer\":\"Ja\"}],\"note\":\"Opdateret til iOS 18\"}"); ok "gyldigt forløb gemmes" '[ "$r" = 201 ]' "$(cat /tmp/body)"
ok "resultat korrekt" '[ "$(jq -r .result_title /tmp/body)" = "Resultat: Softwarefejl løst ved genstart" ]' "$(jq -r .result_title /tmp/body)"
ok "hændelse i sagens historik" '[ "$($PSQL "select count(*) from activity_events where activity_id=$A and type='"'"'troubleshooting'"'"'")" = 1 ]' ""
ok "forløb listes på sagen" '[ "$(curl -s -b $U $B/api/activities/$A/troubleshooting-runs | jq length)" = 1 ]' ""
r=$(code $U -X POST $B/api/troubleshooting/runs -d "{\"flow_id\":$F,\"activity_id\":99999,\"path\":[]}"); ok "ukendt sag afvises" '[ "$r" = 404 ]' "$r"
echo "RESULTAT: $pass OK, $failn fejl"
