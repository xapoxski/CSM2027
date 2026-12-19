#!/bin/bash
# Arbejdsliste (udskriv kø) og sagsudskrifter (servicerapport med/uden pris, kunderapport, følgeseddel).
: "${CSM_ADMIN_PASSWORD:=Admin1234}"; : "${CSM_PSQL:=docker compose -f docker-compose.local.yml exec -T db psql -U servicepartner servicepartner -tAc}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/wl_s.cj; T=/tmp/wl_t.cj; rm -f $S $T; pass=0; failn=0
PSQL="$CSM_PSQL"
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
code(){ local c=$1; shift; curl -s -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' -b $c "$@"; }
pdf(){ local r; r=$(curl -s -o /tmp/wl.pdf -w '%{http_code}' -b $1 "$2"); [ "$r" = 200 ] && head -c4 /tmp/wl.pdf | grep -q %PDF; }
curl -s -c $S -H 'Content-Type: application/json' -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
SUF=$RANDOM; Q="Testkø $SUF"; QE=$(jq -rn --arg q "$Q" '$q|@uri')
SA=$($PSQL "select store_id from warehouses where id=7"); SB=$($PSQL "select store_id from warehouses where id=3")
new_case(){ code $S -X POST $B/api/activities -d "{\"task\":\"Arbejdsliste $1\",\"intake_source\":\"Walk-in\",\"customer_name_snapshot\":\"WL $1 $SUF\",\"product\":\"iPhone 15\",\"serial_number\":\"WL$1$SUF\",\"store_id\":$2}" >/dev/null; jq .id /tmp/body; }
C1=$(new_case A $SA); C2=$(new_case B $SA); C3=$(new_case C $SB); C4=$(new_case D $SA)
TECH=$($PSQL "select id from users where username='admin'")
$PSQL "update activities set queue='$Q' where id in ($C1,$C2,$C3,$C4)" >/dev/null
$PSQL "update activities set priority='Kritisk', eta_at=now()+interval '2 days' where id=$C2" >/dev/null
$PSQL "update activities set assigned_to=NULL where id in ($C2,$C3)" >/dev/null
$PSQL "update activities set assigned_to=$TECH where id=$C1" >/dev/null
$PSQL "update activities set closed=true, status='Afsluttet', closed_at=now() where id=$C4" >/dev/null
$PSQL "insert into parts(activity_id,part_number,description,quantity,status,order_number) values($C1,'WLP-$SUF','Skærm',1,'Bestilt','RB-WL-$SUF'),($C1,'WLX-$SUF','Gammel',1,'Forbrugt','RB-WLX-$SUF')" >/dev/null

w=$(curl -s -b $S "$B/api/worklist?queue=$QE"); ok "køen giver de 3 åbne sager (lukket udelades)" '[ "$(echo $w | jq length)" = 3 ]' "$w"
ok "kritisk sag står øverst" '[ "$(echo $w | jq ".[0].id")" = "$C2" ]' "$(echo $w | jq -c "[.[].id]")"
ok "kun ikke-monterede dele vises" '[ "$(echo $w | jq -c "[.[]|select(.id==$C1)|.open_parts[].part_number]")" = "[\"WLP-$SUF\"]" ]' "$(echo $w | jq -c ".[]|select(.id==$C1)|.open_parts")"
w=$(curl -s -b $S "$B/api/worklist?queue=$QE&assigned_to=$TECH"); ok "filter på tekniker" '[ "$(echo $w | jq -c "[.[].id]")" = "[$C1]" ]' "$w"
w=$(curl -s -b $S "$B/api/worklist?queue=$QE&assigned_to=none"); ok "filter: ikke tildelt" '[ "$(echo $w | jq length)" = 2 ]' "$w"
w=$(curl -s -b $S "$B/api/worklist?queue=$QE&store_id=$SB"); ok "filter på butik" '[ "$(echo $w | jq -c "[.[].id]")" = "[$C3]" ]' "$w"
ok "arbejdsliste-PDF" 'pdf $S "$B/api/worklist.pdf?queue=$QE"' ""
ok "arbejdsliste-PDF er liggende A4" 'grep -aq "MediaBox \[0 0 841.89 595.28\]" /tmp/wl.pdf' ""
ok "tom arbejdsliste giver stadig PDF" 'pdf $S "$B/api/worklist.pdf?queue=findes-ikke-$SUF"' ""
ok "servicerapport" 'pdf $S "$B/api/activities/$C1/report.pdf?type=service"' ""
ok "servicerapport uden priser" 'pdf $S "$B/api/activities/$C1/report.pdf?type=service&prices=0"' ""
ok "kunderapport / kvittering" 'pdf $S "$B/api/activities/$C1/report.pdf?type=customer"' ""
ok "følgeseddel" 'pdf $S "$B/api/activities/$C1/report.pdf?type=delivery"' ""
# Butiksbegrænset medarbejder får kun egen butik på arbejdslisten
code $S -X POST $B/api/users -d "{\"name\":\"WL Butik\",\"email\":\"wl$SUF@t.dk\",\"username\":\"wl$SUF\",\"password\":\"Test12345678\",\"role\":\"agent\",\"store_id\":$SA,\"store_scoped\":true}" >/dev/null
curl -s -c $T -H 'Content-Type: application/json' -X POST $B/api/login -d "{\"login\":\"wl$SUF\",\"password\":\"Test12345678\"}" >/dev/null
w=$(curl -s -b $T "$B/api/worklist?queue=$QE"); ok "butiksbegrænset ser ikke anden butiks sag" '[ "$(echo $w | jq "[.[]|select(.id==$C3)]|length")" = 0 ] && [ "$(echo $w | jq length)" = 2 ]' "$w"
echo "RESULTAT: $pass OK, $failn fejl"
