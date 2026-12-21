#!/bin/bash
# Tilbehørslabels: én label pr. stykke tilbehør fra feltet "Medfølgende tilbehør".
: "${CSM_ADMIN_PASSWORD:=Admin1234}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/lb.cj; rm -f $S
pass=0; failn=0
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
j(){ curl -s -H 'Content-Type: application/json' "$@"; }
j -c $S -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
AID=$(j -b $S -X POST $B/api/activities -d '{"intake_source":"Walk-in","task":"Labeltest","accessories":"Oplader\nCover, Pen; ingen\n- USB-kabel"}' | jq .id)
H=$(curl -s -b $S $B/api/activities/$AID/accessory-labels.print)
ok "fire labels (oplader, cover, pen, USB-kabel)" '[ "$(echo "$H" | grep -o "class=\"sheet\"" | wc -l)" = 4 ]' "$(echo "$H" | grep -o "Tilbehør [0-9]/[0-9]" | tr "\n" " ")"
ok "labels har sagsnr. og tilbehørsnavn" 'echo "$H" | grep -q "#$AID" && echo "$H" | grep -q "USB-kabel" && echo "$H" | grep -q "Tilbehør 4/4"' ""
ok "\"ingen\" giver ikke en label" '! echo "$H" | grep -q ">ingen<"' ""
A2=$(j -b $S -X POST $B/api/activities -d '{"intake_source":"Walk-in","task":"Uden tilbehør"}' | jq .id)
ok "sag uden tilbehør giver en forklaring" 'curl -s -b $S $B/api/activities/$A2/accessory-labels.print | grep -q "Intet tilbehør registreret"' ""
X='<script>alert(1)</script>'
A3=$(j -b $S -X POST $B/api/activities -d "{\"intake_source\":\"Walk-in\",\"task\":\"XSS\",\"accessories\":\"$X\"}" | jq .id)
ok "tilbehørstekst escapes (ingen script)" '! curl -s -b $S $B/api/activities/$A3/accessory-labels.print | grep -q "<script>alert"' ""
ok "kræver login" '[ "$(curl -s -o /dev/null -w "%{http_code}" $B/api/activities/$AID/accessory-labels.print)" = 401 ]' ""
echo "RESULTAT: $pass OK, $failn fejl"
