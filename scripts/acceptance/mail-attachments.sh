#!/bin/bash
# E-mail fra sagen med vedhæftninger (dokumenter, rapporter, prisoverslag, fakturaer).
# Uden mailserver gemmes mailen som "Klar til afsendelse" med navnene på vedhæftningerne.
# Med CSM_SMTP_SINK_DIR (mappe hvor en test-SMTP-server på 127.0.0.1:2525 gemmer .eml-filer) kontrolleres også selve mailen.
: "${CSM_ADMIN_PASSWORD:=Admin1234}"; : "${CSM_PSQL:=docker compose -f docker-compose.local.yml exec -T db psql -U servicepartner servicepartner -tAc}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/ma.cj; U=/tmp/mau.cj; rm -f $S $U
PSQL="$CSM_PSQL"
pass=0; failn=0
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
j(){ curl -s -H 'Content-Type: application/json' "$@"; }
code(){ curl -s -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' "$@"; }
j -c $S -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
SUF=$RANDOM
if [ -n "$CSM_SMTP_SINK_DIR" ]; then
  OLD_SMTP=$($PSQL "select row_to_json(e) from email_settings e where id=1")
  $PSQL "INSERT INTO email_settings(id,smtp_host,smtp_port,encryption,from_name,from_email,enabled,status) VALUES(1,'127.0.0.1',2525,'none','Test','test@csm.local',true,'Test') ON CONFLICT(id) DO UPDATE SET smtp_host='127.0.0.1',smtp_port=2525,encryption='none',username=NULL,from_email='test@csm.local',enabled=true" >/dev/null
  rm -f "$CSM_SMTP_SINK_DIR"/*.eml
fi
r=$(code -b $S -X POST $B/api/activities -d '{"intake_source":"Walk-in","task":"Mailtest","customer_email":"kunde@test.dk","vendor":"Apple","product":"iPhone 13"}'); AID=$(jq .id /tmp/body)
ok "sag oprettet" '[ "$r" = 201 ] || [ "$r" = 200 ]' "$r $(cat /tmp/body)"
printf 'Testbilag %s\n' "$SUF" > /tmp/bilag-$SUF.txt
r=$(curl -s -o /tmp/body -w '%{http_code}' -b $S -F "files=@/tmp/bilag-$SUF.txt;type=text/plain" $B/api/activities/$AID/documents); ok "dokument uploadet" '[ "$r" = 201 ] || [ "$r" = 200 ]' "$r $(cat /tmp/body)"
DID=$($PSQL "select id from documents where activity_id=$AID order by id desc limit 1")
r=$(code -b $S -X POST $B/api/activities/$AID/quotes -d '{"title":"Skærmskift","vat_rate":25,"lines":[{"line_type":"Arbejde","description":"Skærm","quantity":1,"unit_price":1000,"outcome_section":"accepted"}]}'); QID=$(jq .id /tmp/body)
ok "prisoverslag oprettet" '[ -n "$QID" ] && [ "$QID" != null ]' "$(cat /tmp/body)"
o=$(j -b $S $B/api/activities/$AID/mail-attachments)
ok "valgmuligheder: dokument, 4 rapporter, prisoverslag" '[ "$(echo "$o" | jq -r "[(.documents|length),(.reports|length),(.quotes|length)]|@csv")" = "1,4,1" ]' "$o"
r=$(code -b $S -X POST $B/api/activities/$AID/messages -d "{\"channel\":\"E-mail\",\"recipient\":\"kunde@test.dk\",\"subject\":\"Din sag\",\"body\":\"Se vedhæftet\",\"send\":true,\"attachments\":[{\"kind\":\"document\",\"id\":$DID},{\"kind\":\"report\",\"id\":\"customer\"},{\"kind\":\"quote\",\"id\":$QID}]}")
ok "mail med 3 vedhæftninger gemt" '[ "$r" = 201 ] && [ "$(jq ".attachments|length" /tmp/body)" = 3 ]' "$r $(cat /tmp/body)"
ok "navne gemt på mailen" 'jq -r ".attachments[]" /tmp/body | grep -q "bilag-$SUF.txt" && jq -r ".attachments[]" /tmp/body | grep -q "prisoverslag-$QID.pdf"' "$(cat /tmp/body)"
ok "sagshistorik nævner vedhæftninger" '[ "$($PSQL "select count(*) from activity_events where activity_id=$AID and type='"'"'message'"'"' and title like '"'"'%3 vedhæftninger%'"'"'")" = 1 ]' ""
if [ -n "$CSM_SMTP_SINK_DIR" ]; then
  sleep 1; M=$(ls -t "$CSM_SMTP_SINK_DIR"/*.eml 2>/dev/null | head -1)
  ok "mail afsendt (status Afsendt)" '[ "$(jq -r .status /tmp/body)" = Afsendt ]' "$(jq -r .status /tmp/body)"
  ok "mailen har bilag og to PDF'er" '[ -n "$M" ] && [ "$(grep -c "application/pdf" "$M")" -ge 2 ] && grep -q "bilag-$SUF.txt" "$M"' "$M"
  rm -f "$CSM_SMTP_SINK_DIR"/*.eml
  r=$(code -b $S -X POST $B/api/quotes/$QID/action -d '{"action":"send","recipient":"kunde@test.dk"}'); ok "prisoverslag sendt" '[ "$r" = 200 ] || [ "$r" = 204 ]' "$r $(cat /tmp/body)"
  sleep 1; M=$(ls -t "$CSM_SMTP_SINK_DIR"/*.eml 2>/dev/null | head -1)
  ok "prisoverslagsmail har PDF vedhæftet" '[ -n "$M" ] && grep -q "prisoverslag-$QID.pdf" "$M" && grep -q "application/pdf" "$M"' "$M"
fi
# Cc/Bcc og gensendelse
r=$(code -b $S -X POST $B/api/activities/$AID/messages -d '{"channel":"E-mail","recipient":"kunde@test.dk","cc":"ikke-en-mail","body":"x","send":true}'); ok "ugyldig Cc afvises" '[ "$r" = 400 ]' "$r $(cat /tmp/body)"
[ -n "$CSM_SMTP_SINK_DIR" ] && rm -f "$CSM_SMTP_SINK_DIR"/*.eml
r=$(code -b $S -X POST $B/api/activities/$AID/messages -d "{\"channel\":\"E-mail\",\"recipient\":\"kunde@test.dk\",\"cc\":\"chef@test.dk\",\"bcc\":\"arkiv@test.dk\",\"subject\":\"Kopi\",\"body\":\"Med kopi\",\"send\":true,\"attachments\":[{\"kind\":\"report\",\"id\":\"customer\"}]}")
ok "mail med Cc/Bcc gemt" '[ "$r" = 201 ] && [ "$(jq -r .cc /tmp/body)" = chef@test.dk ] && [ "$(jq -r .bcc /tmp/body)" = arkiv@test.dk ]' "$r $(cat /tmp/body)"; MID=$(jq .id /tmp/body)
if [ -n "$CSM_SMTP_SINK_DIR" ]; then
  sleep 1; E=$(ls -t "$CSM_SMTP_SINK_DIR"/*.eml 2>/dev/null | head -1)
  ok "Cc står i mailen" '[ -n "$E" ] && grep -qi "^Cc: chef@test.dk" "$E"' "$E"
  rm -f "$CSM_SMTP_SINK_DIR"/*.eml
  r=$(code -b $S -X POST $B/api/activities/$AID/messages/$MID/resend); ok "gensend lykkes" '[ "$r" = 200 ] && [ "$(jq -r .status /tmp/body)" = Afsendt ]' "$r $(cat /tmp/body)"
  sleep 1; E=$(ls -t "$CSM_SMTP_SINK_DIR"/*.eml 2>/dev/null | head -1)
  ok "gensendt mail har vedhæftningen igen" '[ -n "$E" ] && grep -q "kunderapport-$AID.pdf" "$E"' "$E"
  $PSQL "UPDATE email_settings SET enabled=false WHERE id=1" >/dev/null
  r=$(code -b $S -X POST $B/api/activities/$AID/messages/$MID/resend); ok "gensend uden mailserver: fejl med forklaring" '[ "$r" = 400 ] && [ "$($PSQL "select status from messages where id=$MID")" = "Klar til afsendelse" ] && [ -n "$($PSQL "select error_message from messages where id=$MID")" ]' "$r $(cat /tmp/body)"
  $PSQL "UPDATE email_settings SET enabled=true WHERE id=1" >/dev/null
fi
OTHERM=$(j -b $S -X POST $B/api/activities -d '{"intake_source":"Walk-in","task":"Tredje sag"}' | jq .id)
r=$(code -b $S -X POST $B/api/activities/$OTHERM/messages/$MID/resend); ok "mail kan ikke gensendes via en anden sag" '[ "$r" = 404 ]' "$r"
# afvisninger
r=$(code -b $S -X POST $B/api/activities/$AID/messages -d '{"channel":"E-mail","recipient":"kunde@test.dk","body":"x","send":true,"attachments":[{"kind":"document","id":999999999}]}'); ok "ukendt dokument afvises" '[ "$r" = 400 ]' "$r"
OTHER=$(j -b $S -X POST $B/api/activities -d '{"intake_source":"Walk-in","task":"Anden sag"}' | jq .id)
r=$(code -b $S -X POST $B/api/activities/$OTHER/messages -d "{\"channel\":\"E-mail\",\"recipient\":\"k@test.dk\",\"body\":\"x\",\"attachments\":[{\"kind\":\"document\",\"id\":$DID}]}"); ok "dokument fra anden sag afvises" '[ "$r" = 400 ]' "$r"
r=$(code -b $S -X POST $B/api/activities/$OTHER/messages -d "{\"channel\":\"E-mail\",\"recipient\":\"k@test.dk\",\"body\":\"x\",\"attachments\":[{\"kind\":\"quote\",\"id\":$QID}]}"); ok "prisoverslag fra anden sag afvises" '[ "$r" = 400 ]' "$r"
r=$(code -b $S -X POST $B/api/activities/$AID/messages -d '{"channel":"E-mail","recipient":"k@test.dk","body":"x","attachments":[{"kind":"report","id":"hemmelig"}]}'); ok "ukendt rapport afvises" '[ "$r" = 400 ]' "$r"
r=$(code -b $S -X POST $B/api/activities/$AID/messages -d '{"channel":"E-mail","recipient":"k@test.dk","body":"x","attachments":[{"kind":"invoice","id":1}]}'); ok "ufaktureret/ukendt faktura afvises" '[ "$r" = 400 ]' "$r"
# medarbejder uden økonomiadgang
j -b $S -X POST $B/api/users -d "{\"name\":\"Mail Tekniker\",\"username\":\"mailtek$SUF\",\"email\":\"mailtek$SUF@test.dk\",\"password\":\"Tekniker12345\",\"role\":\"Medarbejder\"}" >/dev/null
j -c $U -X POST $B/api/login -d "{\"login\":\"mailtek$SUF\",\"password\":\"Tekniker12345\"}" >/dev/null
o=$(j -b $U $B/api/activities/$AID/mail-attachments)
ok "uden økonomi: ingen prisoverslag/servicerapport med priser" '[ "$(echo "$o" | jq ".quotes|length")" = 0 ] && ! echo "$o" | jq -r ".reports[].id" | grep -qx service' "$o"
r=$(code -b $U -X POST $B/api/activities/$AID/messages -d "{\"channel\":\"E-mail\",\"recipient\":\"k@test.dk\",\"body\":\"x\",\"attachments\":[{\"kind\":\"quote\",\"id\":$QID}]}"); ok "uden økonomi kan prisoverslag ikke vedhæftes" '[ "$r" = 400 ]' "$r"
r=$(code -b $U -X POST $B/api/activities/$AID/messages -d '{"channel":"E-mail","recipient":"k@test.dk","body":"x","attachments":[{"kind":"report","id":"service-noprices"}]}'); ok "uden økonomi: servicerapport uden priser kan vedhæftes" '[ "$r" = 201 ]' "$r $(cat /tmp/body)"
if [ -n "$CSM_SMTP_SINK_DIR" ]; then
  if [ -n "$OLD_SMTP" ]; then $PSQL "UPDATE email_settings e SET smtp_host=o.smtp_host,smtp_port=o.smtp_port,encryption=o.encryption,username=o.username,from_email=o.from_email,enabled=o.enabled FROM json_populate_record(NULL::email_settings,'$OLD_SMTP'::json) o WHERE e.id=1" >/dev/null
  else $PSQL "DELETE FROM email_settings WHERE id=1" >/dev/null; fi
fi
rm -f /tmp/bilag-$SUF.txt
echo "RESULTAT: $pass OK, $failn fejl"
