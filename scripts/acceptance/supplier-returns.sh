#!/bin/bash
# Leverandørretur (RMA): DOA-sagsdel + lagervare sendes retur, kreditnota, afvisning og rettigheder.
: "${CSM_ADMIN_PASSWORD:=Admin1234}"; : "${CSM_PSQL:=docker compose -f docker-compose.local.yml exec -T db psql -U servicepartner servicepartner -tAc}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/sr_s.cj; T=/tmp/sr_t.cj; rm -f $S $T; pass=0; failn=0
PSQL="$CSM_PSQL"
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
code(){ local c=$1; shift; curl -s -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' -b $c "$@"; }
curl -s -c $S -H 'Content-Type: application/json' -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
SUF=$RANDOM; WS=7; OTHER=3; STORE=$($PSQL "select store_id from warehouses where id=$WS")
# Testdata: leverandør, vare med kostpris, lagerbeholdning og en sag med en DOA-del
code $S -X POST $B/api/suppliers -d "{\"code\":\"RMA$SUF\",\"name\":\"Retur Leverandør $SUF\",\"email\":\"rma$SUF@t.dk\"}" >/dev/null; SUP=$(jq .id /tmp/body)
ok "leverandør oprettet" '[ "$SUP" != null ] && [ -n "$SUP" ]' "$(cat /tmp/body)"
PART=$($PSQL "insert into part_catalog(part_number,description,cost_price,preferred_supplier_id) values('RMA-$SUF','Testskærm $SUF',250,$SUP) returning id" | head -1)
$PSQL "insert into warehouse_stock(warehouse_id,part_catalog_id,quantity) values($WS,$PART,5)" >/dev/null
ACT=$($PSQL "select id from activities order by id limit 1")
DOA=$($PSQL "insert into parts(activity_id,part_catalog_id,part_number,description,quantity,unit_price,type,status,order_number,warehouse_id,supplier_id) values($ACT,$PART,'RMA-$SUF','Testskærm $SUF',1,250,'DOA','DOA','RB-T-$SUF',$WS,$SUP) returning id" | head -1)

c=$(curl -s -b $S "$B/api/supplier-returns/candidates?warehouse_id=$WS"); ok "DOA-delen foreslås til retur" '[ "$(echo $c | jq "[.[]|select(.part_id==$DOA and .supplier_id==$SUP)]|length")" = 1 ]' "$c"
r=$(code $S -X POST $B/api/supplier-returns -d "{\"supplier_id\":$SUP,\"warehouse_id\":$WS,\"lines\":[{\"part_catalog_id\":$PART,\"quantity\":2}]}"); ok "lagerlinje uden årsag afvises" '[ "$r" = 400 ]' "$(cat /tmp/body)"
r=$(code $S -X POST $B/api/supplier-returns -d "{\"supplier_id\":$SUP,\"warehouse_id\":$WS,\"rma_number\":\"RMA-$SUF\",\"lines\":[{\"part_id\":$DOA},{\"part_catalog_id\":$PART,\"quantity\":2,\"reason\":\"Defekt\"}]}")
ok "retur oprettet som kladde med 2 linjer" '[ "$r" = 201 ] && [ "$(jq -r .status /tmp/body)" = Kladde ] && [ "$(jq ".lines|length" /tmp/body)" = 2 ]' "$(cat /tmp/body)"
RID=$(jq .id /tmp/body); RNO=$(jq -r .return_number /tmp/body)
ok "returnummer LR-åååå-nnnnnn" '[[ "$RNO" =~ ^LR-[0-9]{4}-[0-9]{6}$ ]]' "$RNO"
ok "værdi = 3 x 250" '[ "$(jq -r ".value|tonumber|floor" /tmp/body)" = 750 ]' "$(jq .value /tmp/body)"
c=$(curl -s -b $S "$B/api/supplier-returns/candidates?warehouse_id=$WS"); ok "DOA-delen foreslås ikke længere" '[ "$(echo $c | jq "[.[]|select(.part_id==$DOA)]|length")" = 0 ]' ""
r=$(code $S -X POST $B/api/supplier-returns -d "{\"supplier_id\":$SUP,\"warehouse_id\":$WS,\"lines\":[{\"part_id\":$DOA}]}"); ok "samme del kan ikke komme på to returer" '[ "$r" = 400 ]' "$(cat /tmp/body)"
ok "lager urørt før afsendelse (5)" '[ "$($PSQL "select quantity from warehouse_stock where warehouse_id=$WS and part_catalog_id=$PART")" = 5 ]' ""
r=$(code $S -X POST $B/api/supplier-returns/$RID/credit -d '{"credit_note_number":"K1","credited_amount":10}'); ok "kladde kan ikke krediteres" '[ "$r" = 400 ]' "$(cat /tmp/body)"
r=$(curl -s -o /tmp/pdf -w '%{http_code}' -b $S $B/api/supplier-returns/$RID/slip.pdf); ok "returseddel-PDF" '[ "$r" = 200 ] && head -c4 /tmp/pdf | grep -q %PDF' "$r"
r=$(code $S -X POST $B/api/supplier-returns/$RID/ship -d '{"carrier":"GLS","tracking_number":"GLS123"}'); ok "retur afsendt" '[ "$r" = 200 ] && [ "$(jq -r .status /tmp/body)" = Afsendt ]' "$(cat /tmp/body)"
ok "lager 5 -> 3 ved afsendelse" '[ "$($PSQL "select quantity from warehouse_stock where warehouse_id=$WS and part_catalog_id=$PART")" = 3 ]' ""
ok "lagerbevægelse registreret" '[ "$($PSQL "select count(*) from inventory_transactions where reference='"'$RNO'"' and transaction_type='"'leverandørretur'"'")" = 1 ]' ""
ok "sagen har hændelse om retur" '[ "$($PSQL "select count(*) from activity_events where activity_id=$ACT and title like '"'%$RNO%'"'")" -ge 1 ]' ""
ok "delen har returnummer" '[ "$($PSQL "select return_number from parts where id=$DOA")" = "$RNO" ]' ""
r=$(code $S -X POST $B/api/supplier-returns/$RID/cancel -d '{}'); ok "afsendt retur kan ikke annulleres" '[ "$r" = 400 ]' ""
r=$(curl -s -o /tmp/pdf -w '%{http_code}' -b $S "$B/api/reports/supplier-returns.pdf"); ok "rapport: returdele uden kreditnota" '[ "$r" = 200 ] && head -c4 /tmp/pdf | grep -q %PDF' "$r"
r=$(code $S -X POST $B/api/supplier-returns/$RID/credit -d '{"credit_note_number":"KN-1","credited_amount":500}'); ok "delvis kreditnota -> Delvist krediteret" '[ "$r" = 200 ] && [ "$(jq -r .status /tmp/body)" = "Delvist krediteret" ]' "$(cat /tmp/body)"
r=$(code $S -X POST $B/api/supplier-returns/$RID/credit -d '{"credit_note_number":"KN-2","credited_amount":250}'); ok "resten krediteret -> Krediteret (750)" '[ "$r" = 200 ] && [ "$(jq -r .status /tmp/body)" = Krediteret ] && [ "$(jq -r ".credited_amount|tonumber|floor" /tmp/body)" = 750 ] && [ "$(jq -r .credit_note_number /tmp/body)" = "KN-1, KN-2" ]' "$(cat /tmp/body)"
o=$(curl -s -b $S "$B/api/supplier-returns?warehouse_id=$WS&open=true"); ok "krediteret retur er ikke længere åben" '[ "$(echo $o | jq "[.[]|select(.id==$RID)]|length")" = 0 ]' ""

# Afvist retur med lagervarer tilbage på lager
code $S -X POST $B/api/supplier-returns -d "{\"supplier_id\":$SUP,\"warehouse_id\":$WS,\"lines\":[{\"part_catalog_id\":$PART,\"quantity\":1,\"reason\":\"Fejlbestilling\"}]}" >/dev/null; R2=$(jq .id /tmp/body)
code $S -X POST $B/api/supplier-returns/$R2/ship -d '{}' >/dev/null
ok "lager 3 -> 2" '[ "$($PSQL "select quantity from warehouse_stock where warehouse_id=$WS and part_catalog_id=$PART")" = 2 ]' ""
r=$(code $S -X POST $B/api/supplier-returns/$R2/reject -d '{"restock":true}'); ok "afvisning kræver begrundelse" '[ "$r" = 400 ]' ""
r=$(code $S -X POST $B/api/supplier-returns/$R2/reject -d '{"reason":"Ikke returberettiget","restock":true}'); ok "retur afvist" '[ "$r" = 200 ] && [ "$(jq -r .status /tmp/body)" = Afvist ]' "$(cat /tmp/body)"
ok "varen lagt tilbage på lager (2 -> 3)" '[ "$($PSQL "select quantity from warehouse_stock where warehouse_id=$WS and part_catalog_id=$PART")" = 3 ]' ""

# Afsendelse kræver ledig beholdning – alt rulles tilbage
code $S -X POST $B/api/supplier-returns -d "{\"supplier_id\":$SUP,\"warehouse_id\":$WS,\"lines\":[{\"part_catalog_id\":$PART,\"quantity\":9,\"reason\":\"Overskud\"}]}" >/dev/null; R3=$(jq .id /tmp/body)
r=$(code $S -X POST $B/api/supplier-returns/$R3/ship -d '{}'); ok "for mange afvises ved afsendelse" '[ "$r" = 400 ] && [ "$($PSQL "select status from supplier_returns where id=$R3")" = Kladde ]' "$(cat /tmp/body)"
r=$(code $S -X POST $B/api/supplier-returns/$R3/cancel -d '{}'); ok "kladde annulleret" '[ "$r" = 200 ] && [ "$(jq -r .status /tmp/body)" = Annulleret ]' ""

# Rettigheder: medarbejder låst til andet lager uden økonomiadgang
code $S -X POST $B/api/users -d "{\"name\":\"Lise Lager\",\"email\":\"l$SUF@t.dk\",\"username\":\"l$SUF\",\"password\":\"Test12345678\",\"role\":\"employee\",\"store_id\":$($PSQL "select store_id from warehouses where id=$OTHER"),\"default_warehouse_id\":$OTHER,\"warehouse_locked\":true}" >/dev/null; U=$(jq .id /tmp/body)
$PSQL "insert into user_permissions(user_id,permission) values($U,'inventory.adjust') on conflict do nothing" >/dev/null
curl -s -c $T -H 'Content-Type: application/json' -X POST $B/api/login -d "{\"login\":\"l$SUF\",\"password\":\"Test12345678\"}" >/dev/null
r=$(code $T -X POST $B/api/supplier-returns -d "{\"supplier_id\":$SUP,\"warehouse_id\":$WS,\"lines\":[{\"part_catalog_id\":$PART,\"quantity\":1,\"reason\":\"Defekt\"}]}"); ok "låst medarbejder kan ikke oprette retur fra andet lager" '[ "$r" = 403 ]' "$r"
l=$(curl -s -b $T "$B/api/supplier-returns?warehouse_id=$WS"); ok "uden økonomiadgang skjules værdi og kostpris" '[ "$(echo $l | jq "[.[]|select(.id==$RID)][0]|has(\"value\")")" = false ] && [ "$(echo $l | jq "[.[]|select(.id==$RID)][0].lines[0]|has(\"unit_cost\")")" = false ] && [ "$(echo $l | jq "[.[]|select(.id==$RID)][0].can_operate")" = false ]' "$l"
echo "RESULTAT: $pass OK, $failn fejl"
