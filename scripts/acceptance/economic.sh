#!/bin/bash
# e-conomic: faktura og kreditnota (kladde → bogfør), EAN, momskontrol og rate limit – mod en lokal e-conomic-attrap.
# Kræver at CSM kører med ECONOMIC_TEST_BASE_URL=http://127.0.0.1:9911 og ECONOMIC_QUEUE_INTERVAL_MS=1000,
# og at attrappen kører:  node scripts/acceptance/economic-mock.mjs 9911
# Kør med CSM_ECONOMIC_MOCK=http://127.0.0.1:9911. Uden den springes testen over.
: "${CSM_ADMIN_PASSWORD:=Admin1234}"; : "${CSM_PSQL:=docker compose -f docker-compose.local.yml exec -T db psql -U servicepartner servicepartner -tAc}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/ec.cj; rm -f $S
PSQL="$CSM_PSQL"; M="$CSM_ECONOMIC_MOCK"
pass=0; failn=0
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
j(){ curl -s -H 'Content-Type: application/json' "$@"; }
code(){ curl -s -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' "$@"; }
if [ -z "$M" ]; then echo "  (sprunget over – sæt CSM_ECONOMIC_MOCK og start CSM med ECONOMIC_TEST_BASE_URL)"; echo "RESULTAT: 0 OK, 0 fejl"; exit 0; fi
acc(){ $PSQL "select accounting_status from invoices where id=$1"; }
waitfor(){ for n in $(seq 1 20); do [ "$(acc $1)" = "$2" ] && return 0; sleep 1; done; return 1; }
transfer(){ # $1=faktura-id → planlæg, fremryk nedtællingen og vent på kladden
  code -b $S -X POST $B/api/invoices/$1/export-economic >/dev/null
  $PSQL "UPDATE invoices SET economic_transfer_scheduled_at=now() WHERE id=$1 AND accounting_status='Planlagt til e-conomic'" >/dev/null
}
newinvoice(){ # $1=ekstra JSON til sagen, $2=linjetype → udskriver faktura-id (kontrolleret)
  local aid qid iid
  aid=$(j -b $S -X POST $B/api/activities -d "{\"intake_source\":\"Walk-in\",\"task\":\"e-conomic test\",\"company_name\":\"Testfirma ApS\",\"customer_vat_number\":\"DK$CVR\",\"street\":\"Testvej 1\",\"postal_code\":\"3400\",\"city\":\"Hillerød\",\"customer_email\":\"bogholderi@test.dk\",\"contact_name\":\"Bo Holder\",\"serial_number\":\"SN-EC-1\"$1}" | jq .id)
  qid=$(j -b $S -X POST $B/api/activities/$aid/quotes -d "{\"title\":\"Reparation\",\"vat_rate\":25,\"lines\":[{\"line_type\":\"${2:-Arbejde}\",\"description\":\"Skærmskift\",\"quantity\":1,\"unit_price\":800,\"outcome_section\":\"accepted\"},{\"line_type\":\"Reservedel\",\"description\":\"Skærm\",\"quantity\":2,\"unit_price\":349.5,\"outcome_section\":\"accepted\"}]}" | jq .id)
  j -b $S -X POST $B/api/quotes/$qid/action -d '{"action":"accept","response_method":"I butik"}' >/dev/null
  iid=$(j -b $S -X POST $B/api/invoices -d "{\"activity_id\":$aid,\"quote_id\":$qid}" | jq .id)
  for st in "Klar til kontrol" "Kontrolleret"; do j -b $S -X PATCH $B/api/invoices/$iid -d "{\"status\":\"$st\"}" >/dev/null; done
  echo $iid
}
j -c $S -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
curl -s -X POST $M/__mock/reset >/dev/null
CVR=$((10000000 + RANDOM * 3))
PREV=$($PSQL "select coalesce(string_agg(id::text,','),'') from accounting_integrations where enabled")
# 1. Forbindelse
r=$(code -b $S -X POST $B/api/accounting-integrations -d '{"provider":"e-conomic","display_name":"Test e-conomic","base_url":"https://restapi.e-conomic.com","app_secret_token":"demo-secret","agreement_grant_token":"demo-grant","customer_group_number":1,"payment_terms_number":1,"layout_number":1,"vat_zone_number":1,"service_product_number":"SERVICE","parts_product_number":"RESERVEDEL","freight_product_number":"FRAGT","send_by":"none"}')
ok "forbindelse oprettet" '[ "$r" = 201 ] || [ "$r" = 200 ]' "$r $(cat /tmp/body)"; INT=$(jq .id /tmp/body)
r=$(code -b $S -X POST $B/api/accounting-integrations/$INT/validate); ok "forbindelsestest (self, grupper, layout, momszone, varer)" '[ "$r" = 200 ] && jq -r .status /tmp/body | grep -q "FixPhone Test ApS"' "$r $(cat /tmp/body)"
r=$(code -b $S -X POST $B/api/accounting-integrations/$INT/activate); ok "forbindelse aktiveret" '[ "$r" = 204 ]' "$r $(cat /tmp/body)"
# 2. Faktura → kladde → bogfør
IID=$(newinvoice); TOTAL=$($PSQL "select total from invoices where id=$IID")
ok "faktura kontrolleret (total $TOTAL)" '[ "$($PSQL "select status from invoices where id=$IID")" = Kontrolleret ]' ""
transfer $IID; ok "faktura overført som kladde" 'waitfor $IID "Kladde i e-conomic"' "$(acc $IID) $($PSQL "select economic_transfer_error from invoices where id=$IID")"
L=$(curl -s $M/__mock/log); D=$(echo "$L" | jq '.drafts[-1]')
ok "kladde: dansk dato" '[ "$(echo "$D" | jq -r .date)" = "$(TZ=Europe/Copenhagen date +%F)" ]' "$(echo "$D" | jq -r .date)"
ok "kladde: kunde oprettet med CVR" '[ "$(echo "$L" | jq -r ".customers[-1].corporateIdentificationNumber")" = "$CVR" ]' "$(echo "$L" | jq -c ".customers[-1]")"
ok "kladde: varenumre SERVICE + RESERVEDEL" '[ "$(echo "$D" | jq -r "[.lines[].product.productNumber]|join(\",\")")" = "SERVICE,RESERVEDEL" ]' "$(echo "$D" | jq -c .lines)"
ok "kladde: total = CSM ($TOTAL)" '[ "$(echo "$D" | jq .grossAmount)" = "$(echo "$TOTAL" | awk "{printf \"%g\", \$1}")" ]' "$(echo "$D" | jq .grossAmount)"
r=$(code -b $S -X POST $B/api/invoices/$IID/book-economic); ok "faktura bogført" '[ "$r" = 200 ] && [ "$(jq -r .status /tmp/body)" = Faktureret ]' "$r $(cat /tmp/body)"
BOOKED=$($PSQL "select external_invoice_id from invoices where id=$IID")
ok "bogført med sendBy none, e-conomic nr. $BOOKED gemt" '[ "$(curl -s $M/__mock/log | jq -r ".booked[-1].sendBy")" = none ] && [ "$BOOKED" -ge 5000 ]' "$BOOKED"
# 3. Kreditnota → kladde → bogfør
r=$(code -b $S -X POST $B/api/invoices/$IID/credit -d '{"note":"Kunden fortrød"}'); CID=$(jq .id /tmp/body)
ok "kreditnota oprettet som kontrolleret (skal til e-conomic)" '[ "$r" = 201 ] && [ "$(jq -r .status /tmp/body)" = Kontrolleret ]' "$r $(cat /tmp/body)"
ok "original faktura er krediteret" '[ "$($PSQL "select status from invoices where id=$IID")" = Krediteret ]' ""
transfer $CID; ok "kreditnota overført som kladde" 'waitfor $CID "Kladde i e-conomic"' "$(acc $CID) $($PSQL "select economic_transfer_error from invoices where id=$CID")"
D=$(curl -s $M/__mock/log | jq '.drafts[-1]')
ok "kreditnota: negativt antal, positiv pris" '[ "$(echo "$D" | jq "[.lines[]|select(.quantity<0 and .unitNetPrice>0)]|length")" = 2 ]' "$(echo "$D" | jq -c .lines)"
ok "kreditnota: total = -$TOTAL" '[ "$(echo "$D" | jq .grossAmount)" = "-$(echo "$TOTAL" | awk "{printf \"%g\", \$1}")" ]' "$(echo "$D" | jq .grossAmount)"
ok "kreditnota: reference til original e-conomic-faktura" 'echo "$D" | jq -r .references.other | grep -q "krediterer.*e-conomic nr. $BOOKED"' "$(echo "$D" | jq -r .references.other)"
ok "kreditnota: samme kunde som fakturaen" '[ "$(echo "$D" | jq .customer.customerNumber)" = "$(curl -s $M/__mock/log | jq ".booked[-1].customer.customerNumber")" ]' ""
r=$(code -b $S -X POST $B/api/invoices/$CID/book-economic); ok "kreditnota bogført" '[ "$r" = 200 ] && [ "$(jq -r .status /tmp/body)" = Faktureret ]' "$r $(cat /tmp/body)"
ok "kun én kunde oprettet i e-conomic" '[ "$(curl -s $M/__mock/log | jq "[.customers[]|select(.corporateIdentificationNumber==\"$CVR\")]|length")" = 1 ]' ""
# 4. EAN-afsendelse
$PSQL "UPDATE accounting_integrations SET send_by='ean' WHERE id=$INT" >/dev/null
EID=$(newinvoice ',"customer_ean_number":"5790001234567"')
transfer $EID; waitfor $EID "Kladde i e-conomic"
D=$(curl -s $M/__mock/log | jq '.drafts[-1]')
ok "EAN: kladde med recipient.ean, nemHandelType og attention" '[ "$(echo "$D" | jq -r ".recipient.ean,.recipient.nemHandelType" | paste -sd,)" = "5790001234567,ean" ] && [ "$(echo "$D" | jq .recipient.attention.customerContactNumber)" != null ]' "$(echo "$D" | jq -c .recipient) $($PSQL "select economic_transfer_error from invoices where id=$EID")"
r=$(code -b $S -X POST $B/api/invoices/$EID/book-economic); ok "EAN: bogført med sendBy \"EAN\"" '[ "$r" = 200 ] && [ "$(curl -s $M/__mock/log | jq -r ".booked[-1].sendBy")" = EAN ]' "$r $(cat /tmp/body)"
$PSQL "UPDATE accounting_integrations SET send_by='none' WHERE id=$INT" >/dev/null
# 5. Momskontrol: varen er momsfri i e-conomic, men CSM har 25 % moms
$PSQL "UPDATE accounting_integrations SET service_product_number='MOMSFRI' WHERE id=$INT" >/dev/null
VID=$(newinvoice); transfer $VID
ok "forkert moms: overførslen fejler" 'waitfor $VID "Overførsel fejlede"' "$(acc $VID)"
ok "forkert moms: forklarende fejl" '$PSQL "select economic_transfer_error from invoices where id=$VID" | grep -q "passer ikke med CSM"' "$($PSQL "select economic_transfer_error from invoices where id=$VID")"
ok "forkert moms: kladden er slettet i e-conomic" '[ "$(curl -s $M/__mock/log | jq "[.log[]|select(.method==\"DELETE\")]|length")" -ge 1 ]' ""
$PSQL "UPDATE accounting_integrations SET service_product_number='SERVICE' WHERE id=$INT" >/dev/null
# 6. Rate limit (429): planlægges igen i stedet for at fejle
RID=$(newinvoice)
curl -s -X POST $M/__mock/fail-next -H 'Content-Type: application/json' -d '{"status":429,"retryAfter":1}' >/dev/null
transfer $RID; sleep 3
ok "429: planlagt igen, ikke fejlet" '[ "$(acc $RID)" = "Planlagt til e-conomic" ] && $PSQL "select economic_transfer_error from invoices where id=$RID" | grep -q "pause"' "$(acc $RID) $($PSQL "select economic_transfer_error from invoices where id=$RID")"
$PSQL "UPDATE invoices SET economic_transfer_scheduled_at=now() WHERE id=$RID" >/dev/null
ok "429: lykkes ved næste forsøg" 'waitfor $RID "Kladde i e-conomic"' "$(acc $RID)"
# 7. Afvisninger
r=$(code -b $S -X POST $B/api/invoices/$IID/export-economic); ok "allerede bogført faktura kan ikke sendes igen" '[ "$r" = 400 ] || [ "$r" = 409 ]' "$r"
# oprydning: genaktivér tidligere forbindelse
$PSQL "UPDATE accounting_integrations SET enabled=false WHERE id=$INT" >/dev/null
[ -n "$PREV" ] && $PSQL "UPDATE accounting_integrations SET enabled=true WHERE id IN ($PREV)" >/dev/null
echo "RESULTAT: $pass OK, $failn fejl"
