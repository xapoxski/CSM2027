#!/bin/bash
# Prisoverslag som PDF: internt, i partnerportalen og fra kundens svarlink.
: "${CSM_ADMIN_PASSWORD:=Admin1234}"; : "${CSM_PSQL:=docker compose -f docker-compose.local.yml exec -T db psql -U servicepartner servicepartner -tAc}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/qs.cj; P=/tmp/qp.cj; P2=/tmp/qp2.cj; rm -f $S $P $P2
PSQL="$CSM_PSQL"
pass=0; failn=0
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
j(){ curl -s -H 'Content-Type: application/json' "$@"; }
code(){ curl -s -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' "$@"; }
pdf(){ curl -s -o /tmp/q.pdf -w '%{http_code} %{content_type}' "$@"; }
ispdf(){ head -c4 /tmp/q.pdf | grep -q %PDF; }
j -c $S -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
SUF=$RANDOM
j -b $S -X POST $B/api/partner-accounts -d "{\"code\":\"QPDF$SUF\",\"name\":\"PDF-partner\",\"email\":\"q$SUF@test.dk\",\"password\":\"Partner12345\"}" >/dev/null
j -b $S -X POST $B/api/partner-accounts -d "{\"code\":\"QPDX$SUF\",\"name\":\"Anden partner\",\"email\":\"x$SUF@test.dk\",\"password\":\"Partner12345\"}" >/dev/null
j -c $P -X POST $B/api/partner/login -d "{\"login\":\"QPDF$SUF\",\"password\":\"Partner12345\"}" >/dev/null
j -c $P2 -X POST $B/api/partner/login -d "{\"login\":\"QPDX$SUF\",\"password\":\"Partner12345\"}" >/dev/null
r=$(code -b $P -X POST $B/api/partner/activities -d '{"customer_name_snapshot":"Kunde PDF","customer_email":"pdf@test.dk","customer_phone":"12345678","vendor":"Apple","product":"iPhone 14","serial_number":"IMEIPDF1","task":"Batteri","payment_type":"Kundebetalt","intake_delivery_method":"Indleveres i butik","intake_store_id":2}')
ok "partner opretter sag" '[ "$r" = 201 ]' "$(cat /tmp/body)"; AID=$(jq .id /tmp/body)
r=$(code -b $S -X POST $B/api/activities/$AID/quotes -d '{"title":"Batteriskift","text":"Nyt originalt batteri","vat_rate":25,"lines":[{"line_type":"Reservedel","description":"Batteri iPhone 14","quantity":1,"unit_price":600,"outcome_section":"accepted"},{"line_type":"Gebyr","description":"Undersøgelsesgebyr","quantity":1,"unit_price":200,"outcome_section":"rejected"}]}')
ok "prisoverslag oprettet" '[ "$r" = 201 ] || [ "$r" = 200 ]' "$(cat /tmp/body)"; QID=$(jq .id /tmp/body)
r=$(pdf -b $S $B/api/quotes/$QID/pdf); ok "medarbejder henter kladde-PDF ($r)" '[[ "$r" == "200 application/pdf" ]] && ispdf' "$r"
r=$(code -b $P $B/api/partner/quotes/$QID/pdf); ok "kladde-PDF skjult for partner" '[ "$r" = 404 ]' "$r"
$PSQL "UPDATE quotes SET status='Sendt',sent_at=now(),locked_at=now() WHERE id=$QID" >/dev/null
r=$(pdf -b $P $B/api/partner/quotes/$QID/pdf); ok "partner henter sendt prisoverslag ($r)" '[[ "$r" == "200 application/pdf" ]] && ispdf' "$r"
r=$(curl -s -D - -o /dev/null -b $P $B/api/partner/quotes/$QID/pdf | grep -i content-disposition); ok "partner-PDF er download" '[[ "$r" == *attachment* ]]' "$r"
r=$(code -b $P2 $B/api/partner/quotes/$QID/pdf); ok "anden partner kan IKKE hente PDF" '[ "$r" = 404 ]' "$r"
r=$(code $B/api/partner/quotes/$QID/pdf); ok "ingen partner-PDF uden login" '[ "$r" = 401 ]' "$r"
r=$(code -b $P $B/api/quotes/$QID/pdf); ok "partner kan ikke bruge den interne PDF" '[ "$r" = 401 ] || [ "$r" = 403 ]' "$r"
TOKEN="pdftest$SUF$RANDOM$RANDOM"; HASH=$(printf %s "$TOKEN" | sha256sum | cut -d' ' -f1)
$PSQL "UPDATE quotes SET response_token_hash='$HASH',response_token_expires_at=now()+interval '7 days' WHERE id=$QID" >/dev/null
r=$(pdf $B/api/public/quotes/$TOKEN/pdf); ok "kunden henter PDF via svarlink ($r)" '[[ "$r" == "200 application/pdf" ]] && ispdf' "$r"
r=$(code $B/api/public/quotes/forkert$TOKEN/pdf); ok "forkert svarlink giver 404" '[ "$r" = 404 ]' "$r"
r=$(code -b $P -X POST $B/api/partner/quotes/$QID/respond -d '{"decision":"reject","comment":"For dyrt"}'); ok "partner afviser" '[ "$r" = 200 ]' "$(cat /tmp/body)"
r=$(pdf -b $P $B/api/partner/quotes/$QID/pdf); ok "afvist prisoverslag kan stadig hentes" '[[ "$r" == "200 application/pdf" ]] && ispdf' "$r"
r=$(code -b $S $B/api/quotes/999999999/pdf); ok "ukendt prisoverslag giver 404" '[ "$r" = 404 ]' "$r"
r=$(code -b $S $B/api/quotes/abc/pdf); ok "ugyldigt id giver 404" '[ "$r" = 404 ]' "$r"
echo "RESULTAT: $pass OK, $failn fejl"
