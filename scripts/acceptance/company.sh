#!/bin/bash
: "${CSM_ADMIN_PASSWORD:=Admin1234}"; : "${CSM_PSQL:=docker compose -f docker-compose.local.yml exec -T db psql -U servicepartner servicepartner -tAc}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/s.cj; rm -f $S; pass=0; failn=0
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
code(){ curl -s -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' "$@"; }
curl -s -c $S -H 'Content-Type: application/json' -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
ORIG=$(curl -s -b $S $B/api/company)   # gendannes til sidst
r=$(code -X PUT $B/api/company -d '{"company_name":"x"}'); ok "kræver login" '[ "$r" = 401 ]' "$r"
r=$(code -b $S -X PUT $B/api/company -d '{"company_name":""}'); ok "navn påkrævet" '[ "$r" = 400 ]' "$r"
r=$(code -b $S -X PUT $B/api/company -d '{"company_name":"A","vat_number":"123"}'); ok "ugyldigt CVR afvises" '[ "$r" = 400 ]' "$(cat /tmp/body)"
r=$(code -b $S -X PUT $B/api/company -d '{"company_name":"A","logo_data":"data:image/svg+xml;base64,PHN2Zz4="}'); ok "SVG-logo afvises" '[ "$r" = 400 ]' "$(cat /tmp/body)"
r=$(code -b $S -X PUT $B/api/company -d '{"company_name":"Testfirma ApS","slogan":"Vi fikser det","vat_number":"12345678","street":"Slotsgade 41","postal_code":"3400","city":"Hillerød","phone":"48 00 00 00","email":"info@test.dk","bank_name":"Testbank","bank_reg":"1234","bank_account":"0001234567","payment_terms_days":8,"invoice_footer":"Tak for handlen","logo_data":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAPAAAABQCAIAAACoK28rAAAD7klEQVR4Xu3dcUyUdRjA8eeVe4mVSDhsrhpulJFkw1o1lrnVqM2ShRWO0gwydREwK2xlAQrN6SZxamOFYIKiJTk9wxKdWWQCwyJMkKhsuTWd0lqMqxX33r1N341R3uDV/uLh+/mLvTz3u/c9vvvt3W13GNcmpQqgxTgtFwJcQNBQhaChCkFDFYKGKgQNVQgaqhA0VCFoqOIZ/mqWbz0xGi+37JnbR+Np4/9jh4YqBA1VCBqqEDRUIWioQtBQhaChCkFDFYKGKgQNVQgaqhA0VCFoqELQUIWgoQpBQxWChioEDVUIGqoQNFQhaKgywqe+x5q0B+97/unHRSTlzumt7Z0iUrXD9+6aV78+0eO8FPs/a66o3ZWcNHXlS4tN02NZwbzCdXdMT7z0URtLC6akpA99ARc8NnvJ/PRAwDJNT2Xdnvf3HhSR7HlzFmY8ErSCff3+ZSu9Z871ioSfhBvG8F94Pma/xuB0697BHIf+7DiyuzIzp/DMud5HH5o1d/b9iwredI4P86jUmXe9krMwM+eNvn5/TPT4ne+sXltRaxhGblbGU7lFAct68bknZ6XMeGLJa2EnP29pd/PnBDv0lZg0MTbqqsiLG3ZL72+/u1kif1FmUVllX79fRPr6/cVlm1bkZYXs0OoNWwKWJSLVH3x094ykiIhxYScJ2iWCvhKl6zfv3+Y9+EVbfcOhI20dbpZITIj/tvvHwcnj3T/cetMU27a7vv/JOej/488F+cUi4SfdPAVECNqFSNOzr6bcGSxZX32s4+QO34FPDjfPSZ25ZsUL+w59ubZiq4tl/sUwDNu2IzwRztHcrIyHH7j3urjYe9Ke/c9SzuTlrj9msUOPbCBgpWW/PDgXNzEmIf7Gto6u7XsaDzS1HPVVuwn6u1Onk6dNbevoctZJnnZz96mfr46Kuu2WhPbOnoraXXW7G3ua6kXCT458lriIt+0um21LTXnRDZMniUhszIRfzp53s8Tb79WXLl86IfoaEYmJHl9SsHTj5p01H378en626bmwrSyenx4MhUTCT7p5CnDL4crQW45jx0+WeKuXrfLWeIv/+nsgGAzlFa4Lu0qk6Wms2+D8qrW9c1V51fWT4xq2vDUwEDBNz6btvqbWbwzDSEyIP+qrOnv+1/qGTy0rKCKHm7+6dNLViUJ42w66cMsBVQgaqhA0VCFoqELQUIWgoQpBQxWChioEDVUIGqoQNFQhaKhC0FCFoKEKQUMVgoYqBA1VCBqqEDRUIWioQtBQhaChCkFDFYKGKgQNVQgaqhA0VCFoqELQUIWgocoI/wULGF3YoaEKQUMVgoYqBA1VCBqqEDRUIWioQtBQ5R/C5Feu0AHm5wAAAABJRU5ErkJggg=="}'); ok "gem firmaoplysninger" '[ "$r" = 200 ]' "$(cat /tmp/body)"
ok "offentlig: navn opdateret" '[ "$(curl -s $B/api/public/company | jq -r .company_name)" = "Testfirma ApS" ]' ""
ok "offentlig: ingen bankoplysninger" '[ "$(curl -s $B/api/public/company | jq "has(\"bank_account\")")" = false ]' ""
ok "kasse synkroniseret" '[ "$($CSM_PSQL "select company_name||vat_number from pos_settings")" = "Testfirma ApS12345678" ]' ""
curl -s -b $S -o /tmp/inv2.pdf $B/api/invoices/1/pdf; ok "faktura-PDF genereres" 'head -c4 /tmp/inv2.pdf | grep -q %PDF' ""
curl -s -b $S -o /tmp/rep.pdf "$B/api/reports/activities.pdf"; ok "rapport-PDF genereres" 'head -c4 /tmp/rep.pdf | grep -q %PDF' "$(head -c200 /tmp/rep.pdf)"
curl -s -b $S -o /tmp/q.pdf "$B/api/quotes/1/pdf"; ok "prisoverslag-PDF genereres" 'head -c4 /tmp/q.pdf | grep -q %PDF' ""
curl -s -o /dev/null -b $S -H 'Content-Type: application/json' -X PUT $B/api/company -d "$ORIG"
ok "oprindelige firmaoplysninger gendannet" '[ "$(curl -s $B/api/public/company | jq -r .company_name)" = "$(echo "$ORIG" | jq -r .company_name)" ]' ""
echo "RESULTAT: $pass OK, $failn fejl"
