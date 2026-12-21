#!/bin/bash
# Drift: offentlig sagsstatus, sager der står stille, reklamation, partnerafsender, mailskabeloner, SMS/tofaktor (forberedt).
: "${CSM_ADMIN_PASSWORD:=Admin1234}"; : "${CSM_PSQL:=docker compose -f docker-compose.local.yml exec -T db psql -U servicepartner servicepartner -tAc}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/op.cj; T=/tmp/opt.cj; rm -f $S $T
PSQL="$CSM_PSQL"
pass=0; failn=0
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
j(){ curl -s -H 'Content-Type: application/json' "$@"; }
code(){ curl -s -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' "$@"; }
j -c $S -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
SUF=$RANDOM
OLD=$(j -b $S $B/api/operations/settings)
# --- 1. Offentlig sagsstatus
AID=$(j -b $S -X POST $B/api/activities -d '{"intake_source":"Walk-in","task":"Statustest","customer_phone":"+45 22 33 44 55","postal_code":"3400","vendor":"Apple","product":"iPhone 15"}' | jq .id)
r=$(code "$B/api/public/case-status?case=$AID&code=22334455"); ok "status med sagsnr. + telefon" '[ "$r" = 200 ] && [ "$(jq -r .status /tmp/body)" = Ny ] && [ "$(jq -r .product /tmp/body)" = "Apple iPhone 15" ]' "$r $(cat /tmp/body)"
r=$(code "$B/api/public/case-status?case=$AID&code=3400"); ok "status med sagsnr. + postnummer" '[ "$r" = 200 ]' "$r"
r=$(code "$B/api/public/case-status?case=$AID&code=11111111"); ok "forkert telefon giver 404" '[ "$r" = 404 ]' "$r"
r=$(code "$B/api/public/case-status?case=$AID&code=2233"); ok "4 cifre af telefonnummer er ikke nok" '[ "$r" = 404 ]' "$r"
r=$(code "$B/api/public/case-status?case=999999999&code=22334455"); ok "ukendt sag giver samme 404" '[ "$r" = 404 ]' "$r"
ok "svaret indeholder ingen kundedata" '! curl -s "$B/api/public/case-status?case=$AID&code=22334455" | grep -q "22334455\|3400\|customer"' ""
j -b $S -X PATCH $B/api/activities/$AID -d '{"status":"Klar til afhentning"}' >/dev/null
ok "klar til afhentning vises som klar" '[ "$(curl -s "$B/api/public/case-status?case=$AID&code=22334455" | jq .ready)" = true ]' "$(curl -s "$B/api/public/case-status?case=$AID&code=22334455")"
ok "statussiden /status findes" '[ "$(curl -s -o /dev/null -w "%{http_code}" $B/status)" = 200 ]' ""
j -b $S -X PUT $B/api/operations/settings -d '{"public_status_enabled":false}' >/dev/null
r=$(code "$B/api/public/case-status?case=$AID&code=22334455"); ok "kan slås fra" '[ "$r" = 404 ] && grep -q "ikke slået til" /tmp/body' "$r $(cat /tmp/body)"
j -b $S -X PUT $B/api/operations/settings -d '{"public_status_enabled":true}' >/dev/null
# --- 4. Sager der står stille
j -b $S -X PUT $B/api/operations/settings -d '{"stale_no_change_days":5,"stale_waiting_customer_days":7,"stale_ready_pickup_days":30}' >/dev/null
$PSQL "INSERT INTO activity_events(activity_id,type,title,created_at) VALUES($AID,'status','Status ændret til Klar til afhentning',now()-interval '40 days')" >/dev/null
$PSQL "DELETE FROM activity_events WHERE activity_id=$AID AND type='status' AND created_at>now()-interval '1 day'" >/dev/null
I2=$(j -b $S -X POST $B/api/activities -d '{"intake_source":"Walk-in","task":"Står stille"}' | jq .id)
$PSQL "UPDATE activities SET updated_at=now()-interval '9 days' WHERE id=$I2" >/dev/null
d=$(j -b $S $B/api/alerts/stale)
ok "ikke afhentet > 30 dage fundet" '[ "$(echo "$d" | jq "[.ready[]|select(.id==$AID)]|length")" = 1 ]' "$(echo "$d" | jq -c .thresholds)"
ok "ingen ændringer > 5 dage fundet (9 dage)" '[ "$(echo "$d" | jq "[.idle[]|select(.id==$I2)][0].days")" = 9 ]' ""
r=$(code -b $S -X PUT $B/api/operations/settings -d '{"alert_emails":"ikke-en-mail"}'); ok "ugyldig advarselsmail afvises" '[ "$r" = 400 ]' "$r"
r=$(code -b $S -X POST $B/api/alerts/stale/send-now); ok "send nu uden modtagere giver forklaring" '[ "$r" = 200 ] && jq -r .reason /tmp/body | grep -q "modtagere"' "$r $(cat /tmp/body)"
# --- 6. Reklamation
SER="IMEI$SUF$RANDOM"
P1=$(j -b $S -X POST $B/api/activities -d "{\"intake_source\":\"Walk-in\",\"task\":\"Skærm\",\"serial_number\":\"$SER\"}" | jq .id)
$PSQL "UPDATE activities SET closed=true,closed_at=now()-interval '2 months',status='Afsluttet',close_code='Repareret' WHERE id=$P1" >/dev/null
c=$(j -b $S "$B/api/activities-serial-check?serial=$SER")
ok "serietjek markerer reklamationsperiode" '[ "$(echo "$c" | jq ".recent[0].within_warranty")" = true ] && [ "$(echo "$c" | jq .warranty_months)" = 6 ]' "$c"
r=$(code -b $S -X POST $B/api/activities -d "{\"intake_source\":\"Walk-in\",\"task\":\"Skærm igen\",\"serial_number\":\"$SER\",\"payment_type\":\"Garanti/Reklamation\",\"warranty_parent_activity_id\":$P1}"); W=$(jq .id /tmp/body)
ok "ny sag oprettet som reklamation" '[ "$r" = 201 ] && [ "$(jq .warranty_parent_activity_id /tmp/body)" = "$P1" ]' "$r $(cat /tmp/body)"
h=$(j -b $S $B/api/activities/$W/warranty-history); ok "sagen viser den tidligere sag" '[ "$(echo "$h" | jq .parent.id)" = "$P1" ]' "$h"
$PSQL "UPDATE activities SET closed_at=now()-interval '8 months' WHERE id=$P1" >/dev/null
ok "uden for reklamationsperioden: ingen markering" '[ "$(j -b $S "$B/api/activities-serial-check?serial=$SER" | jq "[.recent[]|select(.within_warranty)]|length")" = 0 ]' ""
# --- 7. Partnerafsender og mailskabeloner
PID=$(j -b $S -X POST $B/api/partner-accounts -d "{\"code\":\"OPS$SUF\",\"name\":\"Ops Partner\",\"email\":\"ops$SUF@test.dk\",\"password\":\"Partner12345\"}" | jq .id)
r=$(code -b $S -X PUT $B/api/partner-accounts/$PID/mail-identity -d '{"mail_from_name":"Ops Partner via FixPhone","mail_reply_to":"service@opspartner.dk"}'); ok "partnerafsender gemt" '[ "$r" = 200 ]' "$r $(cat /tmp/body)"
r=$(code -b $S -X PUT $B/api/partner-accounts/$PID/mail-identity -d '{"mail_reply_to":"ikke en mail"}'); ok "ugyldig svaradresse afvises" '[ "$r" = 400 ]' "$r"
r=$(code -b $S -X PUT $B/api/partner-accounts/$PID/mail-identity -d '{"mail_from_name":"Ond <x@y.dk>"}'); ok "afsendernavn med < > afvises" '[ "$r" = 400 ]' "$r"
j -b $S -X PUT $B/api/partner-accounts/$PID/mail-identity -d '{"mail_from_name":"Ops Partner via FixPhone","mail_reply_to":"service@opspartner.dk"}' >/dev/null
r=$(code -b $S -X POST $B/api/communication-templates -d "{\"name\":\"Afhentning påmindelse $SUF\",\"channel\":\"E-mail\",\"subject\":\"Din {{produkt}} venter – sag {{sagsnr}}\",\"body\":\"Hej {{kunde}}. Se status: {{statuslink}}\",\"trigger_events\":[\"MANUAL\"]}")
ok "manuel skabelon oprettet" '[ "$r" = 201 ]' "$r $(cat /tmp/body)"; TID=$(jq .id /tmp/body)
t=$(j -b $S $B/api/activities/$AID/message-templates)
ok "skabelon flettet med sagens data og statuslink" 'echo "$t" | jq -r ".[]|select(.id==$TID)|.subject" | grep -q "Apple iPhone 15 venter – sag $AID" && echo "$t" | jq -r ".[]|select(.id==$TID)|.body" | grep -q "/status?sag=$AID"' "$t"
r=$(code -b $S -X POST $B/api/activities/$AID/communication-trigger -d '{"trigger_event":"MANUAL"}'); ok "manuel skabelon kan ikke udløses automatisk" '[ "$r" = 400 ]' "$r"
if [ -n "$CSM_SMTP_SINK_DIR" ]; then
  $PSQL "INSERT INTO email_settings(id,smtp_host,smtp_port,encryption,from_name,from_email,enabled,status) VALUES(1,'127.0.0.1',2525,'none','FixPhone','test@csm.local',true,'Test') ON CONFLICT(id) DO UPDATE SET smtp_host='127.0.0.1',smtp_port=2525,encryption='none',username=NULL,from_name='FixPhone',from_email='test@csm.local',enabled=true" >/dev/null
  PA=$(j -b $S -X POST $B/api/activities -d "{\"intake_source\":\"Partner\",\"task\":\"Partnermail\",\"partner_account_id\":$PID}" | jq .id)
  rm -f "$CSM_SMTP_SINK_DIR"/*.eml
  j -b $S -X POST $B/api/activities/$PA/messages -d '{"channel":"E-mail","recipient":"kunde@test.dk","body":"Hej","send":true}' >/dev/null
  sleep 1; E=$(ls -t "$CSM_SMTP_SINK_DIR"/*.eml 2>/dev/null | head -1)
  ok "mail om partnersag: partnerens navn og svaradresse" '[ -n "$E" ] && grep -q "Ops Partner via FixPhone" "$E" && grep -qi "^Reply-To: service@opspartner.dk" "$E" && grep -qi "test@csm.local" "$E"' "$(grep -i "^from:\|^reply-to:" "$E")"
  rm -f "$CSM_SMTP_SINK_DIR"/*.eml
  j -b $S -X POST $B/api/activities/$AID/messages -d '{"channel":"E-mail","recipient":"kunde@test.dk","body":"Hej","send":true}' >/dev/null
  sleep 1; E=$(ls -t "$CSM_SMTP_SINK_DIR"/*.eml 2>/dev/null | head -1)
  ok "almindelig sag: standardafsender" '[ -n "$E" ] && ! grep -q "Ops Partner" "$E"' ""
  $PSQL "UPDATE email_settings SET enabled=false WHERE id=1" >/dev/null
fi
# --- 5. SMS (forberedt) og 2. tofaktor (forberedt)
r=$(code -b $S -X PUT $B/api/sms-settings -d '{"provider":"gatewayapi","sender":"FixPhone","enabled":true}'); ok "SMS kan ikke slås til uden token" '[ "$r" = 400 ]' "$r"
r=$(code -b $S -X PUT $B/api/sms-settings -d '{"provider":"gatewayapi","sender":"FixPhone","enabled":false}'); ok "SMS-opsætning gemmes slået fra" '[ "$r" = 200 ] && [ "$(jq .enabled /tmp/body)" = false ]' "$r $(cat /tmp/body)"
j -b $S -X PUT $B/api/sms-settings -d '{"provider":"none"}' >/dev/null
j -b $S -X POST $B/api/users -d "{\"name\":\"TOTP Test\",\"username\":\"totp$SUF\",\"email\":\"totp$SUF@test.dk\",\"password\":\"Totp12345678\",\"role\":\"Medarbejder\"}" >/dev/null
$PSQL "UPDATE users SET totp_enabled=true WHERE username='totp$SUF'" >/dev/null
r=$(code -c $T -X POST $B/api/login -d "{\"login\":\"totp$SUF\",\"password\":\"Totp12345678\"}"); ok "tofaktor: login kræver kode, når det er slået til" '[ "$r" = 401 ] && [ "$(jq .totp_required /tmp/body)" = true ]' "$r $(cat /tmp/body)"
r=$(code -c $T -X POST $B/api/login -d "{\"login\":\"totp$SUF\",\"password\":\"Totp12345678\",\"totp_code\":\"123456\"}"); ok "tofaktor: forkert kode afvises" '[ "$r" = 401 ]' "$r"
$PSQL "UPDATE users SET totp_enabled=false WHERE username='totp$SUF'" >/dev/null
r=$(code -c $T -X POST $B/api/login -d "{\"login\":\"totp$SUF\",\"password\":\"Totp12345678\"}"); ok "uden tofaktor: almindeligt login som før" '[ "$r" = 200 ]' "$r"
# --- backupstatus
r=$(code -b $S $B/api/system/backup-status); ok "backupstatus kan læses" '[ "$r" = 200 ]' "$r $(cat /tmp/body)"
# gendan driftsindstillinger
j -b $S -X PUT $B/api/operations/settings -d "$OLD" >/dev/null
echo "RESULTAT: $pass OK, $failn fejl"
