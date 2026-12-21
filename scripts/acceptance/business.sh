#!/bin/bash
# Prisaftaler, reservedelssøgning, dele hos teknikere, rettigheder pr. status/kø, kundesøgning i e-conomic, engelske kundemails.
: "${CSM_ADMIN_PASSWORD:=Admin1234}"; : "${CSM_PSQL:=docker compose -f docker-compose.local.yml exec -T db psql -U servicepartner servicepartner -tAc}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/bu.cj; U=/tmp/buu.cj; rm -f $S $U
PSQL="$CSM_PSQL"; M="$CSM_ECONOMIC_MOCK"
pass=0; failn=0
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
j(){ curl -s -H 'Content-Type: application/json' "$@"; }
code(){ curl -s -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' "$@"; }
j -c $S -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
SUF=$RANDOM
OLD=$(j -b $S $B/api/operations/settings)
# --- Katalog til testen
P1=$(j -b $S -X POST $B/api/part-catalog -d "{\"part_number\":\"SKAERM-$SUF\",\"description\":\"Skærm testmodel $SUF\",\"manufacturer\":\"Testfab$SUF\",\"part_type\":\"Reservedel\",\"sales_price\":1000,\"cost_price\":500}" | jq .id)
P2=$(j -b $S -X POST $B/api/part-catalog -d "{\"part_number\":\"BATT-$SUF\",\"description\":\"Batteri testmodel $SUF\",\"manufacturer\":\"Testfab$SUF\",\"part_type\":\"Reservedel\",\"sales_price\":400,\"cost_price\":150}" | jq .id)
SV=$(j -b $S -X POST $B/api/part-catalog -d "{\"part_number\":\"YD-$SUF\",\"description\":\"Diagnose $SUF\",\"part_type\":\"Ydelse\",\"sales_price\":300}" | jq .id)
ok "katalogvarer oprettet" '[ "$P1" != null ] && [ "$P2" != null ] && [ "$SV" != null ]' "$P1 $P2 $SV"
WH=$($PSQL "select id from warehouses where active order by id limit 1")
$PSQL "INSERT INTO warehouse_stock(warehouse_id,part_catalog_id,quantity,location) VALUES($WH,$P1,7,'A-12') ON CONFLICT(warehouse_id,part_catalog_id) DO UPDATE SET quantity=7,location='A-12'" >/dev/null
# --- Bedre søgning
r=$(j -b $S "$B/api/part-search?q=testmodel%20$SUF")
ok "søgning på beskrivelse finder dele og ydelser" '[ "$(echo "$r" | jq "[.items[]|select(.part_number|endswith(\"$SUF\"))]|length")" -ge 2 ]' "$(echo "$r" | jq -c "[.items[].part_number]")"
ok "beholdning pr. lager med placering" '[ "$(echo "$r" | jq "[.items[]|select(.id==$P1)][0].stock[0].quantity")" = 7 ] && [ "$(echo "$r" | jq -r "[.items[]|select(.id==$P1)][0].stock[0].location")" = A-12 ]' "$(echo "$r" | jq -c "[.items[]|select(.id==$P1)][0].stock")"
r=$(j -b $S "$B/api/part-search?q=testmodel%20$SUF&in_stock=true")
ok "kun på lager: batteri uden lager skjules" '[ "$(echo "$r" | jq "[.items[]|select(.id==$P2)]|length")" = 0 ] && [ "$(echo "$r" | jq "[.items[]|select(.id==$P1)]|length")" = 1 ]' ""
r=$(j -b $S "$B/api/part-search?manufacturer=Testfab$SUF")
ok "filter på producent" '[ "$(echo "$r" | jq ".items|length")" = 2 ]' "$(echo "$r" | jq -c "[.items[].part_number]")"
# --- Prisaftale
PID=$(j -b $S -X POST $B/api/partner-accounts -d "{\"code\":\"PA$SUF\",\"name\":\"Aftalepartner $SUF\",\"email\":\"pa$SUF@test.dk\",\"password\":\"Partner12345\"}" | jq .id)
r=$(code -b $S -X POST $B/api/price-agreements -d "{\"partner_account_id\":$PID,\"name\":\"Aftale $SUF\",\"labor_rate\":650,\"parts_discount_percent\":10,\"services_discount_percent\":50,\"items\":[{\"part_catalog_id\":$P2,\"fixed_price\":299}]}")
ok "prisaftale oprettet" '[ "$r" = 201 ]' "$r $(cat /tmp/body)"; GID=$(jq .id /tmp/body)
r=$(code -b $S -X POST $B/api/price-agreements -d "{\"partner_account_id\":$PID,\"name\":\"Dublet\"}"); ok "kun én aftale pr. partner" '[ "$r" = 400 ]' "$r"
r=$(code -b $S -X PUT $B/api/price-agreements/$GID -d '{"parts_discount_percent":150}'); ok "rabat over 100 % afvises" '[ "$r" = 400 ]' "$r"
AID=$(j -b $S -X POST $B/api/activities -d "{\"intake_source\":\"Partner\",\"task\":\"Aftaletest\",\"partner_account_id\":$PID}" | jq .id)
ok "ny partnersag får aftalt timepris 650" '[ "$($PSQL "select labor_rate::int from activities where id=$AID")" = 650 ]' "$($PSQL "select labor_rate from activities where id=$AID")"
r=$(j -b $S "$B/api/part-search?q=testmodel%20$SUF&activity_id=$AID")
ok "søgning på sagen: 10 % rabat på skærm (900)" '[ "$(echo "$r" | jq "[.items[]|select(.id==$P1)][0].price")" = 900 ] && [ "$(echo "$r" | jq "[.items[]|select(.id==$P1)][0].list_price")" = 1000 ]' "$(echo "$r" | jq -c "[.items[]|select(.id==$P1)][0]|{price,list_price}")"
ok "fast pris på batteri (299)" '[ "$(echo "$r" | jq "[.items[]|select(.id==$P2)][0].price")" = 299 ]' ""
ok "50 % på ydelse (150)" '[ "$(j -b $S "$B/api/part-search?q=YD-$SUF&activity_id=$AID" | jq "[.items[]|select(.id==$SV)][0].price")" = 150 ]' ""
c=$(j -b $S "$B/api/part-catalog?activity_id=$AID&search=SKAERM-$SUF"); ok "kataloget viser aftalepris på sagen" '[ "$(echo "$c" | jq ".[0].sales_price")" = 900 ]' "$(echo "$c" | jq -c ".[0]|{sales_price,list_price}")"
r=$(code -b $S -X POST $B/api/activities/$AID/parts -d "{\"part_catalog_id\":$SV,\"quantity\":1}"); ok "ydelse uden pris får aftalepris på sagen" '[ "$r" = 201 ] && [ "$(jq .unit_price /tmp/body | tr -d \")" = 150.00 ]' "$r $(cat /tmp/body)"
W=$(j -b $S -X POST $B/api/activities -d '{"intake_source":"Walk-in","task":"Uden aftale"}' | jq .id)
ok "sag uden partner: listepris" '[ "$(j -b $S "$B/api/part-search?q=SKAERM-$SUF&activity_id=$W" | jq ".items[0].price")" = 1000 ]' ""
j -b $S -X PUT $B/api/price-agreements/$GID -d "{\"name\":\"Aftale $SUF\",\"valid_to\":\"2020-01-01\",\"valid_from\":\"2019-01-01\",\"items\":[]}" >/dev/null
ok "udløbet aftale bruges ikke" '[ "$(j -b $S "$B/api/part-search?q=SKAERM-$SUF&activity_id=$AID" | jq ".items[0].price")" = 1000 ]' ""
# --- Rettigheder pr. status og kø
PROF=$(j -b $S -X POST $B/api/permission-profiles -d "{\"name\":\"Begrænset $SUF\",\"permissions\":[\"activities.edit\"],\"hidden_menus\":[],\"allowed_statuses\":[\"Ny\",\"Under diagnose\"],\"allowed_queues\":[\"Indskrivning\"]}" | jq .id)
j -b $S -X POST $B/api/users -d "{\"name\":\"Begrænset $SUF\",\"username\":\"beg$SUF\",\"email\":\"beg$SUF@test.dk\",\"password\":\"Begraens12345\",\"role\":\"Medarbejder\"}" >/dev/null
UID2=$($PSQL "select id from users where username='beg$SUF'"); $PSQL "UPDATE users SET profile_id=$PROF WHERE id=$UID2" >/dev/null
j -c $U -X POST $B/api/login -d "{\"login\":\"beg$SUF\",\"password\":\"Begraens12345\"}" >/dev/null
L=$(j -b $U $B/api/lookups); ok "lookups: kun tilladte statusser" '[ "$(echo "$L" | jq -c .settable_statuses)" = "[\"Ny\",\"Under diagnose\"]" ]' "$(echo "$L" | jq -c .settable_statuses)"
r=$(code -b $U -X POST $B/api/activities/$W/status -d '{"status":"Under diagnose","queue":"Indskrivning","priority":"Normal","note":"ok"}'); ok "tilladt status virker" '[ "$r" = 200 ] || [ "$r" = 204 ]' "$r $(cat /tmp/body)"
r=$(code -b $U -X POST $B/api/activities/$W/status -d '{"status":"Afsluttet","queue":"Indskrivning","priority":"Normal","close_code":"Repareret","note":"x"}'); ok "forbudt status afvises (403)" '[ "$r" = 403 ]' "$r $(cat /tmp/body)"
r=$(code -b $U -X PATCH $B/api/activities/$W -d '{"queue":"Reparation"}'); ok "forbudt kø afvises (403)" '[ "$r" = 403 ]' "$r $(cat /tmp/body)"
r=$(code -b $U -X POST $B/api/activities -d '{"intake_source":"Walk-in","task":"x","queue":"Reparation"}'); ok "oprettelse i forbudt kø afvises" '[ "$r" = 403 ]' "$r"
r=$(code -b $S -X POST $B/api/activities/$W/status -d '{"status":"Afventer kunde","queue":"Reparation","priority":"Normal","note":"admin"}'); ok "administrator er ikke begrænset" '[ "$r" = 200 ] || [ "$r" = 204 ]' "$r $(cat /tmp/body)"
# --- Dele hos teknikere
j -b $S -X PUT $B/api/operations/settings -d '{"parts_reminder_days":3}' >/dev/null
TECH=$(j -b $S -X POST $B/api/activities -d "{\"intake_source\":\"Walk-in\",\"task\":\"Teknikerdel\",\"assigned_to\":$UID2}" | jq .id)
PARTID=$($PSQL "INSERT INTO parts(activity_id,part_number,description,quantity,unit_price,status,supplied_at,order_number) VALUES($TECH,'SKAERM-$SUF','Skærm testmodel',1,900,'Klar til montering',now()-interval '5 days','RD-T$SUF') RETURNING id" | head -1)
DOA=$($PSQL "INSERT INTO parts(activity_id,part_number,description,quantity,unit_price,status,type,updated_at,order_number) VALUES($TECH,'BATT-$SUF','Batteri defekt',1,0,'DOA','DOA',now()-interval '4 days','RD-D$SUF') RETURNING id" | head -1)
d=$(j -b $S $B/api/parts/at-technicians)
ok "udleveret del > 3 dage vises hos teknikeren" '[ "$(echo "$d" | jq "[.items[]|select(.id==$PARTID and .technician_id==$UID2 and .kind==\"unused\")]|length")" = 1 ]' "$(echo "$d" | jq -c ".items[:3]")"
ok "defekt DOA-del vises som til retur" '[ "$(echo "$d" | jq "[.items[]|select(.id==$DOA and .kind==\"defect\")]|length")" = 1 ]' ""
ok "teknikeren ser kun sine egne" '[ "$(j -b $U $B/api/parts/at-technicians | jq "[.items[]|select(.technician_id!=$UID2)]|length")" = 0 ]' ""
$PSQL "UPDATE parts SET status='Forbrugt' WHERE id=$PARTID" >/dev/null
ok "forbrugt del forsvinder fra listen" '[ "$(j -b $S $B/api/parts/at-technicians | jq "[.items[]|select(.id==$PARTID)]|length")" = 0 ]' ""
if [ -n "$CSM_SMTP_SINK_DIR" ]; then
  $PSQL "UPDATE parts SET status='Klar til montering' WHERE id=$PARTID" >/dev/null
  $PSQL "INSERT INTO email_settings(id,smtp_host,smtp_port,encryption,from_name,from_email,enabled,status) VALUES(1,'127.0.0.1',2525,'none','FixPhone','test@csm.local',true,'Test') ON CONFLICT(id) DO UPDATE SET smtp_host='127.0.0.1',smtp_port=2525,encryption='none',username=NULL,from_email='test@csm.local',enabled=true" >/dev/null
  rm -f "$CSM_SMTP_SINK_DIR"/*.eml
  r=$(code -b $S -X POST $B/api/parts/at-technicians/remind); ok "rykker sendt" '[ "$r" = 200 ] && [ "$(jq .sent /tmp/body)" -ge 1 ]' "$r $(cat /tmp/body)"
  sleep 1; ok "rykkeren går til teknikeren og nævner delen" 'grep -l "beg$SUF@test.dk" "$CSM_SMTP_SINK_DIR"/*.eml | xargs grep -l "RD-T$SUF" >/dev/null' ""
fi
# --- Engelske kundemails
j -b $S -X PUT $B/api/operations/settings -d '{"english_mails_enabled":true}' >/dev/null
ok "flag synligt for medarbejdere" '[ "$(j -b $U $B/api/operations/flags | jq .english_mails_enabled)" = true ]' ""
T=$(j -b $S -X POST $B/api/communication-templates -d "{\"name\":\"Klar $SUF\",\"channel\":\"E-mail\",\"subject\":\"Din {{produkt}} er klar\",\"body\":\"Hej {{kunde}}, status: {{status}}\",\"subject_en\":\"Your {{produkt}} is ready\",\"body_en\":\"Hi {{kunde}}, status: {{status}}\",\"trigger_events\":[\"MANUAL\"]}" | jq .id)
ok "skabelon med engelsk tekst gemt" '[ "$($PSQL "select subject_en from communication_templates where id=$T")" = "Your {{produkt}} is ready" ]' ""
CU=$(j -b $S -X POST $B/api/customers -d "{\"name\":\"English Customer $SUF\",\"language\":\"Engelsk\",\"email\":\"en$SUF@test.dk\"}" | jq .id)
EA=$(j -b $S -X POST $B/api/activities -d "{\"intake_source\":\"Walk-in\",\"task\":\"Engelsk\",\"customer_id\":$CU,\"vendor\":\"Apple\",\"product\":\"iPad\",\"status\":\"Ny\"}" | jq .id)
ok "sagen arver kundens sprog (Engelsk)" '[ "$($PSQL "select customer_language from activities where id=$EA")" = Engelsk ]' "$($PSQL "select customer_language from activities where id=$EA")"
t=$(j -b $S $B/api/activities/$EA/message-templates | jq ".[]|select(.id==$T)")
ok "skabelon flettes på engelsk med engelsk status" '[ "$(echo "$t" | jq -r .subject)" = "Your Apple iPad is ready" ] && echo "$t" | jq -r .body | grep -q "Registered"' "$t"
DA=$(j -b $S -X POST $B/api/activities -d '{"intake_source":"Walk-in","task":"Dansk","vendor":"Apple","product":"iPad"}' | jq .id)
ok "dansk sag får dansk tekst" '[ "$(j -b $S $B/api/activities/$DA/message-templates | jq -r ".[]|select(.id==$T)|.subject")" = "Din Apple iPad er klar" ]' ""
j -b $S -X PUT $B/api/operations/settings -d '{"english_mails_enabled":false}' >/dev/null
ok "når fluebenet er fjernet: dansk igen" '[ "$(j -b $S $B/api/activities/$EA/message-templates | jq -r ".[]|select(.id==$T)|.subject")" = "Din Apple iPad er klar" ]' ""
r=$(code -b $S -X PATCH $B/api/activities/$EA -d '{"customer_language":"Fransk"}'); ok "ugyldigt sprog afvises" '[ "$r" = 400 ]' "$r"
# --- Kundesøgning i e-conomic
if [ -n "$M" ]; then
  curl -s -X POST $M/__mock/add-customer -H 'Content-Type: application/json' -d "{\"name\":\"Hansen & Søn ApS $SUF\",\"corporateIdentificationNumber\":\"3$SUF\",\"address\":\"Byvej 2\",\"zip\":\"3400\",\"city\":\"Hillerød\",\"email\":\"bogholderi@hansen.dk\"}" >/dev/null
  INT=$($PSQL "select id from accounting_integrations where provider='e-conomic' order by id desc limit 1")
  PREV=$($PSQL "select coalesce(string_agg(id::text,','),'') from accounting_integrations where enabled")
  if [ -n "$INT" ]; then $PSQL "UPDATE accounting_integrations SET enabled=(id=$INT)" >/dev/null; fi
  r=$(code -b $S "$B/api/economic/customers/search?q=hansen"); ok "søg på navn i e-conomic" '[ "$r" = 200 ] && [ "$(jq "[.[]|select(.name|contains(\"$SUF\"))]|length" /tmp/body)" = 1 ]' "$r $(cat /tmp/body)"
  EN=$(jq "[.[]|select(.name|contains(\"$SUF\"))][0].customerNumber" /tmp/body)
  r=$(code -b $S "$B/api/economic/customers/search?q=$EN"); ok "søg på kundenummer" '[ "$(jq "[.[]|select(.customerNumber==$EN)]|length" /tmp/body)" = 1 ]' "$(cat /tmp/body)"
  r=$(code -b $S -X POST $B/api/customers -d "{\"name\":\"Hansen & Søn ApS $SUF\",\"economic_customer_number\":$EN}"); ok "kunde oprettet med e-conomic-nummer" '[ "$r" = 201 ] && [ "$(jq .economic_customer_number /tmp/body)" = "$EN" ]' "$r $(cat /tmp/body)"
  ok "søgning viser, at kunden findes i CSM" '[ "$(j -b $S "$B/api/economic/customers/search?q=hansen" | jq "[.[]|select(.customerNumber==$EN)][0].csm_customer_id")" != null ]' ""
  r=$(code -b $S -X POST $B/api/customers -d "{\"name\":\"Dublet\",\"economic_customer_number\":$EN}"); ok "samme e-conomic-kunde kan ikke oprettes to gange" '[ "$r" = 409 ]' "$r"
  [ -n "$INT" ] && $PSQL "UPDATE accounting_integrations SET enabled=false" >/dev/null && [ -n "$PREV" ] && $PSQL "UPDATE accounting_integrations SET enabled=true WHERE id IN ($PREV)" >/dev/null
fi
$PSQL "UPDATE accounting_integrations SET enabled=false WHERE provider='e-conomic' AND NOT EXISTS (SELECT 1 WHERE '${PREV:-}'<>'')" >/dev/null 2>&1
r=$(code -b $S "$B/api/economic/customers/search?q=hansen"); ok "uden e-conomic: forklarende fejl" '[ "$r" = 400 ] && grep -q "ikke forbundet" /tmp/body || [ "$r" = 200 ]' "$r $(cat /tmp/body)"
j -b $S -X PUT $B/api/operations/settings -d "$OLD" >/dev/null
echo "RESULTAT: $pass OK, $failn fejl"
