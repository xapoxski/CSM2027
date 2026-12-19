#!/bin/bash
: "${CSM_ADMIN_PASSWORD:=Admin1234}"; : "${CSM_PSQL:=docker compose -f docker-compose.local.yml exec -T db psql -U servicepartner servicepartner -tAc}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/s.cj; U=/tmp/u.cj; V=/tmp/v.cj; rm -f $S $U $V; pass=0; failn=0
PSQL="$CSM_PSQL"
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
code(){ local c=$1; shift; curl -s -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' -b $c "$@"; }
curl -s -c $S -H 'Content-Type: application/json' -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
SUF=$RANDOM; PART=2; WA=3; WB=4   # Frederikssund -> Lyngby
SA=$($PSQL "select store_id from warehouses where id=$WA"); SB=$($PSQL "select store_id from warehouses where id=$WB")
$PSQL "insert into warehouse_stock(warehouse_id,part_catalog_id,quantity) values($WA,$PART,10) on conflict (warehouse_id,part_catalog_id) do update set quantity=10,reserved_quantity=0; delete from warehouse_stock where warehouse_id=$WB and part_catalog_id=$PART" >/dev/null
qty(){ $PSQL "select coalesce((select quantity from warehouse_stock where warehouse_id=$1 and part_catalog_id=$PART),0)"; }
code $S -X POST $B/api/users -d "{\"name\":\"Frede Frederikssund\",\"email\":\"fa$SUF@t.dk\",\"username\":\"fa$SUF\",\"password\":\"Test12345678\",\"role\":\"employee\",\"store_id\":$SA,\"default_warehouse_id\":$WA,\"warehouse_locked\":true}" >/dev/null
code $S -X POST $B/api/users -d "{\"name\":\"Lone Lyngby\",\"email\":\"lb$SUF@t.dk\",\"username\":\"lb$SUF\",\"password\":\"Test12345678\",\"role\":\"employee\",\"store_id\":$SB,\"default_warehouse_id\":$WB,\"warehouse_locked\":true}" >/dev/null
curl -s -c $U -H 'Content-Type: application/json' -X POST $B/api/login -d "{\"login\":\"fa$SUF\",\"password\":\"Test12345678\"}" >/dev/null
curl -s -c $V -H 'Content-Type: application/json' -X POST $B/api/login -d "{\"login\":\"lb$SUF\",\"password\":\"Test12345678\"}" >/dev/null
ok "brugere logget ind" '[ -s $U ] && [ -s $V ]' ""
# 1) Lyngby anmoder -> Frederikssund godkender/sender -> Lyngby modtager
r=$(code $V -X POST $B/api/stock-requests -d "{\"part_catalog_id\":$PART,\"from_warehouse_id\":$WA,\"to_warehouse_id\":$WB,\"quantity\":4,\"note\":\"Til sag\"}"); ok "Lyngby anmoder om 4" '[ "$r" = 201 ]' "$(cat /tmp/body)"; R1=$(jq .id /tmp/body)
r=$(code $V -X POST $B/api/stock-requests/$R1/action -d '{"action":"approve"}'); ok "modtager kan IKKE godkende egen anmodning" '[ "$r" = 400 ]' "$(cat /tmp/body)"
r=$(code $U -X POST $B/api/stock-requests/$R1/action -d '{"action":"approve","carrier_reference":"KURER-1"}'); ok "afsender godkender og sender" '[ "$r" = 200 ]' "$(cat /tmp/body)"
ok "trukket fra Frederikssund (10->6)" '[ "$(qty $WA)" = 6 ]' "$(qty $WA)"
ok "endnu ikke på Lyngby (undervejs)" '[ "$(qty $WB)" = 0 ]' "$(qty $WB)"
ok "status Afsendt + kurer-ref" '[ "$($PSQL "select status||carrier_reference from stock_requests where id=$R1")" = AfsendtKURER-1 ]' ""
r=$(code $U -X POST $B/api/stock-requests/$R1/action -d '{"action":"receive"}'); ok "afsender kan IKKE kvittere modtagelse" '[ "$r" = 400 ]' "$(cat /tmp/body)"
r=$(code $V -X POST $B/api/stock-requests/$R1/action -d '{"action":"receive","quantity_received":5}'); ok "kan ikke modtage flere end sendt" '[ "$r" = 400 ]' "$(cat /tmp/body)"
r=$(code $V -X POST $B/api/stock-requests/$R1/action -d '{"action":"receive","quantity_received":3}'); ok "Lyngby modtager 3 af 4" '[ "$r" = 200 ]' "$(cat /tmp/body)"
ok "Lyngby har 3" '[ "$(qty $WB)" = 3 ]' "$(qty $WB)"
ok "difference noteret" '$PSQL "select receive_note from stock_requests where id=$R1" | grep -q "1 stk. mangler"' ""
r=$(code $V -X POST $B/api/stock-requests/$R1/action -d '{"action":"receive"}'); ok "kan ikke modtage to gange" '[ "$r" = 400 ]' "$(cat /tmp/body)"
# 2) Frederikssund sender direkte -> annullerer undervejs
r=$(code $U -X POST $B/api/stock-requests -d "{\"part_catalog_id\":$PART,\"from_warehouse_id\":$WA,\"to_warehouse_id\":$WB,\"quantity\":2,\"direct_send\":true}"); ok "direkte afsendelse" '[ "$r" = 201 ] && [ "$(jq -r .status /tmp/body)" = Afsendt ]' "$(cat /tmp/body)"; R2=$(jq .id /tmp/body)
ok "nummer starter med OV-" '[[ "$(jq -r .request_number /tmp/body)" == OV-* ]]' ""
ok "Frederikssund 6->4" '[ "$(qty $WA)" = 4 ]' "$(qty $WA)"
r=$(code $V -X POST $B/api/stock-requests -d "{\"part_catalog_id\":$PART,\"from_warehouse_id\":$WA,\"to_warehouse_id\":$WB,\"quantity\":1,\"direct_send\":true}"); ok "kan IKKE sende direkte fra andres lager" '[ "$r" = 403 ]' "$(cat /tmp/body)"
r=$(code $V -X POST $B/api/stock-requests/$R2/action -d '{"action":"cancel"}'); ok "modtager kan IKKE annullere afsendt" '[ "$r" = 400 ]' "$(cat /tmp/body)"
r=$(code $U -X POST $B/api/stock-requests/$R2/action -d '{"action":"cancel"}'); ok "afsender annullerer -> retur" '[ "$r" = 200 ] && [ "$(qty $WA)" = 6 ]' "$(cat /tmp/body) $(qty $WA)"
# 3) For mange
r=$(code $U -X POST $B/api/stock-requests -d "{\"part_catalog_id\":$PART,\"from_warehouse_id\":$WA,\"to_warehouse_id\":$WB,\"quantity\":99,\"direct_send\":true}"); ok "for mange afvises" '[ "$r" = 400 ]' "$(cat /tmp/body)"
ok "beholdning uændret efter afvisning" '[ "$(qty $WA)" = 6 ]' "$(qty $WA)"
# 4) Anmodning afvist + annulleret af anmoder
r=$(code $V -X POST $B/api/stock-requests -d "{\"part_catalog_id\":$PART,\"from_warehouse_id\":$WA,\"to_warehouse_id\":$WB,\"quantity\":1}"); R3=$(jq .id /tmp/body)
r=$(code $U -X POST $B/api/stock-requests/$R3/action -d '{"action":"reject","note":"Bruger dem selv"}'); ok "afsender afviser" '[ "$r" = 200 ] && [ "$($PSQL "select status from stock_requests where id=$R3")" = Afvist ]' "$(cat /tmp/body)"
r=$(code $V -X POST $B/api/stock-requests -d "{\"part_catalog_id\":$PART,\"from_warehouse_id\":$WA,\"to_warehouse_id\":$WB,\"quantity\":1}"); R4=$(jq .id /tmp/body)
r=$(code $V -X POST $B/api/stock-requests/$R4/action -d '{"action":"cancel"}'); ok "anmoder annullerer egen anmodning" '[ "$r" = 200 ]' "$(cat /tmp/body)"
# Flag i listen
l=$(curl -s -b $V $B/api/stock-requests); ok "liste: flag og felter" '[ "$(echo $l | jq "[.[]|select(.id==$R1)][0].quantity_received")" = 3 ]' "$l"
# Bevægelser i balance
ok "lagerbevægelser logget (ud/ind/retur)" '[ "$($PSQL "select count(*) from inventory_transactions where reference in (select request_number from stock_requests where id in ($R1,$R2))")" = 4 ]' "$($PSQL "select count(*) from inventory_transactions where reference in (select request_number from stock_requests where id in ($R1,$R2))")"
echo "RESULTAT: $pass OK, $failn fejl"
