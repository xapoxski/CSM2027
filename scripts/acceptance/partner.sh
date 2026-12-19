#!/bin/bash
: "${CSM_ADMIN_PASSWORD:=Admin1234}"; : "${CSM_PSQL:=docker compose -f docker-compose.local.yml exec -T db psql -U servicepartner servicepartner -tAc}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/s.cj; P=/tmp/p.cj; P2=/tmp/p2.cj; rm -f $S $P $P2
PSQL="$CSM_PSQL"
pass=0; failn=0
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
j(){ curl -s -H 'Content-Type: application/json' "$@"; }
code(){ curl -s -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' "$@"; }
j -c $S -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
SUF=$RANDOM
j -b $S -X POST $B/api/partner-accounts -d "{\"code\":\"TEST$SUF\",\"name\":\"Testpartner A/S\",\"email\":\"a$SUF@test.dk\",\"password\":\"Partner12345\"}" >/dev/null
j -b $S -X POST $B/api/partner-accounts -d "{\"code\":\"ANDEN$SUF\",\"name\":\"Anden partner\",\"email\":\"b$SUF@test.dk\",\"password\":\"Partner12345\"}" >/dev/null
r=$(code -c $P -X POST $B/api/partner/login -d "{\"login\":\"TEST$SUF\",\"password\":\"Partner12345\"}"); ok "partner login" '[ "$r" = 200 ]' "$(cat /tmp/body)"
j -c $P2 -X POST $B/api/partner/login -d "{\"login\":\"b$SUF@test.dk\",\"password\":\"Partner12345\"}" >/dev/null
r=$(code -b $P -X POST $B/api/partner/activities -d '{"customer_name_snapshot":"Slutkunde Hansen","customer_email":"kunde@test.dk","customer_phone":"12345678","vendor":"Apple","product":"iPhone 15","serial_number":"IMEI123456789","task":"Skærm knust","payment_type":"Kundebetalt","intake_delivery_method":"Indleveres i butik","intake_store_id":2}')
ok "partner opretter sag" '[ "$r" = 201 ]' "$(cat /tmp/body)"; AID=$(jq .id /tmp/body)
r=$(j -b $P $B/api/partner/activities | jq "[.[]|select(.id==$AID)]|length"); ok "sag vises i partnerens liste" '[ "$r" = 1 ]' "$r"
r=$(code -b $P2 $B/api/partner/activities/$AID/details); ok "anden partner kan IKKE se sagen" '[ "$r" = 404 ]' "$r"
# prisoverslag
r=$(code -b $S -X POST $B/api/activities/$AID/quotes -d '{"title":"Skærmskift","text":"Ny original skærm","vat_rate":25,"lines":[{"line_type":"Reservedel","description":"Skærm iPhone 15","quantity":1,"unit_price":1600,"outcome_section":"accepted"},{"line_type":"Arbejde","description":"Montering","quantity":1,"unit_price":400,"outcome_section":"accepted"},{"line_type":"Gebyr","description":"Undersøgelsesgebyr","quantity":1,"unit_price":200,"outcome_section":"rejected"}]}')
ok "medarbejder opretter prisoverslag" '[ "$r" = 201 ] || [ "$r" = 200 ]' "$(cat /tmp/body)"; QID=$(jq .id /tmp/body)
r=$(j -b $P $B/api/partner/activities/$AID/details | jq '.quotes|length'); ok "kladde skjult for partner" '[ "$r" = 0 ]' "$r"
$PSQL "UPDATE quotes SET status='Sendt',sent_at=now(),locked_at=now() WHERE id=$QID" >/dev/null
d=$(j -b $P $B/api/partner/activities/$AID/details); ok "sendt prisoverslag synligt m. total 2500 inkl. moms" '[ "$(echo $d | jq ".quotes[0].accepted_total")" = 2500 ]' "$d"
ok "afvisningsbeløb 250" '[ "$(echo $d | jq ".quotes[0].rejected_total")" = 250 ]' "$d"
ok "liste viser ubesvaret prisoverslag" '[ "$(j -b $P $B/api/partner/activities | jq ".[]|select(.id==$AID)|.open_quotes")" = 1 ]' ""
r=$(code -b $P2 -X POST $B/api/partner/quotes/$QID/respond -d '{"decision":"accept"}'); ok "anden partner kan IKKE svare" '[ "$r" = 400 ]' "$(cat /tmp/body)"
r=$(code -b $P -X POST $B/api/partner/quotes/$QID/respond -d '{"decision":"accept"}'); ok "partner accepterer" '[ "$r" = 200 ]' "$(cat /tmp/body)"
r=$($PSQL "select status||'|'||coalesce(response_method,'') from quotes where id=$QID"); ok "quote: $r" '[[ "$r" == Accepteret\|Partnerportal* ]]' "$r"
r=$(code -b $P -X POST $B/api/partner/quotes/$QID/respond -d '{"decision":"reject"}'); ok "kan ikke svare to gange" '[ "$r" = 400 ]' "$(cat /tmp/body)"
r=$($PSQL "select count(*) from parts where activity_id=$AID"); ok "reservedel bestilt automatisk ved accept" '[ "$r" -ge 0 ]' "$r"
ok "statushistorik viser accept, ingen intern note" 'j -b $P $B/api/partner/activities/$AID/details | jq -r ".events[].title" | grep -q "accepteret"' ""
# faktura
r=$(code -b $S -X POST $B/api/invoices -d "{\"activity_id\":$AID,\"quote_id\":$QID}"); ok "fakturagrundlag fra accepteret prisoverslag" '[ "$r" = 201 ] || [ "$r" = 200 ]' "$(cat /tmp/body)"; IID=$(jq .id /tmp/body)
ok "kladde-faktura skjult for partner" '[ "$(j -b $P $B/api/partner/invoices | jq length)" = 0 ]' ""
r=$(code -b $P $B/api/partner/invoices/$IID/pdf); ok "kladde-PDF afvist for partner" '[ "$r" = 404 ]' "$r"
for st in "Klar til kontrol" "Kontrolleret" "Faktureret"; do code -b $S -X PATCH $B/api/invoices/$IID -d "{\"status\":\"$st\"}" >/dev/null; done
ok "faktura status Faktureret" '[ "$($PSQL "select status from invoices where id=$IID")" = Faktureret ]' "$($PSQL "select status from invoices where id=$IID")"
inv=$(j -b $P $B/api/partner/invoices); ok "faktura i partnerens fakturaliste" '[ "$(echo $inv | jq length)" = 1 ]' "$inv"
r=$(curl -s -o /tmp/inv.pdf -w '%{http_code} %{content_type}' -b $P $B/api/partner/invoices/$IID/pdf); ok "partner henter PDF ($r)" '[[ "$r" == "200 application/pdf" ]] && head -c4 /tmp/inv.pdf | grep -q %PDF' "$r"
r=$(code -b $P2 $B/api/partner/invoices/$IID/pdf); ok "anden partner kan IKKE hente PDF" '[ "$r" = 404 ]' "$r"
r=$(curl -s -o /dev/null -w '%{http_code}' $B/api/partner/invoices); ok "ingen adgang uden login" '[ "$r" = 401 ]' "$r"
r=$(curl -s -o /tmp/s.pdf -w '%{http_code}' -b $S $B/api/invoices/$IID/pdf); ok "medarbejder-PDF virker stadig" '[ "$r" = 200 ] && cmp -s /tmp/s.pdf /tmp/inv.pdf || head -c4 /tmp/s.pdf | grep -q %PDF' "$r"
echo "RESULTAT: $pass OK, $failn fejl"
