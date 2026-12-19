#!/bin/bash
: "${CSM_ADMIN_PASSWORD:=Admin1234}"; : "${CSM_PSQL:=docker compose -f docker-compose.local.yml exec -T db psql -U servicepartner servicepartner -tAc}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/s.cj; T=/tmp/t.cj; rm -f $S $T; pass=0; failn=0
PSQL="$CSM_PSQL"
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
code(){ local c=$1; shift; curl -s -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' -b $c "$@"; }
curl -s -c $S -H 'Content-Type: application/json' -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
SUF=$RANDOM; WS=7; STORE=$($PSQL "select store_id from warehouses where id=$WS"); PART=2
code $S -X POST $B/api/users -d "{\"name\":\"Villy Varebil\",\"email\":\"v$SUF@t.dk\",\"username\":\"v$SUF\",\"password\":\"Test12345678\",\"role\":\"employee\",\"store_id\":$STORE,\"default_warehouse_id\":$WS,\"warehouse_locked\":true}" >/dev/null; TECH=$(jq .id /tmp/body)
r=$(code $S -X POST $B/api/warehouses -d "{\"code\":\"VAN$SUF\",\"name\":\"Servicebil $SUF\",\"warehouse_type\":\"VanKit\",\"store_id\":$STORE,\"assigned_user_id\":$TECH}"); ok "VanKit oprettet med tekniker" '[ "$r" = 201 ]' "$(cat /tmp/body)"; VAN=$(jq .id /tmp/body)
curl -s -c $T -H 'Content-Type: application/json' -X POST $B/api/login -d "{\"login\":\"v$SUF\",\"password\":\"Test12345678\"}" >/dev/null
l=$(curl -s -b $T $B/api/vankits); ok "tekniker ser sin bil (is_mine, can_operate)" '[ "$(echo $l | jq "[.[]|select(.id==$VAN and .is_mine and .can_operate)]|length")" = 1 ]' "$l"
r=$(code $T -X PUT $B/api/vankits/$VAN/levels -d "{\"part_catalog_id\":$PART,\"reorder_level\":5}"); ok "tekniker kan IKKE ændre standardantal" '[ "$r" = 403 ]' "$r"
r=$(code $S -X PUT $B/api/vankits/$VAN/levels -d "{\"part_catalog_id\":$PART,\"reorder_level\":5}"); ok "admin sætter standardantal 5" '[ "$r" = 200 ]' "$(cat /tmp/body)"
$PSQL "insert into warehouse_stock(warehouse_id,part_catalog_id,quantity) values($WS,$PART,8) on conflict (warehouse_id,part_catalog_id) do update set quantity=8,reserved_quantity=0" >/dev/null
d=$(curl -s -b $T $B/api/vankits/$VAN/items); ok "forslag = 5 (standard 5, i bil 0)" '[ "$(echo $d | jq ".items[]|select(.part_catalog_id==$PART)|.suggested")" = 5 ]' "$d"
ok "butikkens tilgængelige vises (8)" '[ "$(echo $d | jq ".items[]|select(.part_catalog_id==$PART)|.store_available")" = 8 ]' "$d"
r=$(code $T -X POST $B/api/vankits/$VAN/refill -d "{\"from_warehouse_id\":$WS,\"lines\":[{\"part_catalog_id\":$PART,\"quantity\":5}]}"); ok "tekniker genopfylder fra eget butikslager" '[ "$r" = 201 ]' "$(cat /tmp/body)"
ok "butik 8->3" '[ "$($PSQL "select quantity from warehouse_stock where warehouse_id=$WS and part_catalog_id=$PART")" = 3 ]' ""
d=$(curl -s -b $T $B/api/vankits/$VAN/items); ok "undervejs 5, nyt forslag 0" '[ "$(echo $d | jq ".items[]|select(.part_catalog_id==$PART)|.in_transit")" = 5 ] && [ "$(echo $d | jq ".items[]|select(.part_catalog_id==$PART)|.suggested")" = 0 ]' "$d"
REQ=$(curl -s -b $T $B/api/stock-requests | jq "[.[]|select(.to_warehouse_id==$VAN)][0].id"); ok "tekniker ser overførslen til bilen" '[ "$REQ" != null ]' ""
ok "kan modtage" '[ "$(curl -s -b $T $B/api/stock-requests | jq ".[]|select(.id==$REQ)|.can_receive")" = true ]' ""
r=$(code $T -X POST $B/api/stock-requests/$REQ/action -d '{"action":"receive"}'); ok "tekniker kvitterer i bilen" '[ "$r" = 200 ]' "$(cat /tmp/body)"
ok "bil har 5" '[ "$($PSQL "select quantity from warehouse_stock where warehouse_id=$VAN and part_catalog_id=$PART")" = 5 ]' ""
r=$(code $T -X POST $B/api/vankits/$VAN/refill -d "{\"from_warehouse_id\":1,\"lines\":[{\"part_catalog_id\":$PART,\"quantity\":1}]}"); ok "kan IKKE genopfylde fra andres lager" '[ "$r" = 403 ]' "$r"
r=$(code $T -X POST $B/api/vankits/$VAN/refill -d "{\"from_warehouse_id\":$WS,\"lines\":[{\"part_catalog_id\":$PART,\"quantity\":99}]}"); ok "for mange afvises (alt rulles tilbage)" '[ "$r" = 400 ] && [ "$($PSQL "select quantity from warehouse_stock where warehouse_id=$WS and part_catalog_id=$PART")" = 3 ]' "$(cat /tmp/body)"
r=$(code $S -X PUT $B/api/vankits/$VAN/assign -d '{"assigned_user_id":null}'); ok "admin fjerner tekniker" '[ "$r" = 200 ]' ""
ok "tekniker mister adgang til bilen" '[ "$(curl -s -b $T $B/api/vankits | jq ".[]|select(.id==$VAN)|.can_operate")" = false ]' ""
echo "RESULTAT: $pass OK, $failn fejl"
