#!/bin/bash
# Rettighedsprofiler: profil + egne rettigheder, skjulte menupunkter og håndhævelse på serveren.
: "${CSM_ADMIN_PASSWORD:=Admin1234}"
B=${CSM_URL:-http://localhost:8090}; S=/tmp/pf_s.cj; T=/tmp/pf_t.cj; rm -f $S $T; pass=0; failn=0
ok(){ if eval "$2"; then echo "  OK   $1"; pass=$((pass+1)); else echo "  FEJL $1 -> $3"; failn=$((failn+1)); fi; }
code(){ local c=$1; shift; curl -s -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' -b $c "$@"; }
curl -s -c $S -H 'Content-Type: application/json' -X POST $B/api/login -d '{"login":"admin","password":"'"$CSM_ADMIN_PASSWORD"'"}' >/dev/null
SUF=$RANDOM
c=$(curl -s -b $S $B/api/permission-catalog); ok "katalog med danske navne og menupunkter" '[ "$(echo $c | jq "[.permissions[]|select(.key==\"inventory.adjust\" and .label!=null)]|length")" = 1 ] && [ "$(echo $c | jq ".menus|length")" -ge 10 ]' "$c"
p=$(curl -s -b $S $B/api/permission-profiles); ok "standardprofiler findes (Butiksmedarbejder, Tekniker …)" '[ "$(echo $p | jq "[.[]|select(.name==\"Tekniker\" or .name==\"Butiksmedarbejder\")]|length")" = 2 ]' "$p"
r=$(code $S -X POST $B/api/permission-profiles -d '{"name":"X","permissions":["root.all"]}'); ok "ukendt rettighed afvises" '[ "$r" = 400 ]' "$(cat /tmp/body)"
ALL=$(echo $c | jq -c '[.menus[].key]')
r=$(code $S -X POST $B/api/permission-profiles -d "{\"name\":\"X$SUF\",\"hidden_menus\":$ALL}"); ok "alle menupunkter skjult afvises" '[ "$r" = 400 ]' "$(cat /tmp/body)"
r=$(code $S -X POST $B/api/permission-profiles -d "{\"name\":\"Lagertest $SUF\",\"description\":\"Test\",\"permissions\":[\"inventory.adjust\"],\"hidden_menus\":[\"pos\",\"invoices\"]}"); P=$(jq .id /tmp/body)
ok "profil oprettet" '[ "$r" = 201 ]' "$(cat /tmp/body)"
r=$(code $S -X POST $B/api/permission-profiles -d "{\"name\":\"Lagertest $SUF\"}"); ok "dubletnavn afvises" '[ "$r" = 400 ]' "$(cat /tmp/body)"

code $S -X POST $B/api/users -d "{\"name\":\"Profil Test\",\"email\":\"pt$SUF@t.dk\",\"username\":\"pt$SUF\",\"password\":\"Test12345678\",\"role\":\"agent\"}" >/dev/null; U=$(jq .id /tmp/body)
l=$(curl -s -c $T -H 'Content-Type: application/json' -X POST $B/api/login -d "{\"login\":\"pt$SUF\",\"password\":\"Test12345678\"}")
ok "login-svar har samme felter som /me" '[ "$(echo $l | jq "has(\"hidden_menus\") and has(\"permissions\")")" = true ]' "$l"
r=$(code $T -X POST $B/api/supplier-returns -d '{}'); ok "uden profil: lagerhandling nægtes (mangler rettighed)" '[ "$r" = 403 ] && grep -q "mangler rettigheden" /tmp/body' "$r"
r=$(code $T $B/api/permission-profiles); ok "medarbejder kan ikke se profiler" '[ "$r" = 403 ]' "$r"
r=$(code $S -X PUT $B/api/users/$U/permissions -d "{\"profile_id\":$P,\"permissions\":[\"reports.view\"]}"); ok "profil + egen rettighed tildelt" '[ "$r" = 204 ]' "$(cat /tmp/body)"
m=$(curl -s -b $T $B/api/me); ok "/me: profilens og egne rettigheder" '[ "$(echo $m | jq "(.permissions|index(\"inventory.adjust\")!=null) and (.permissions|index(\"reports.view\")!=null)")" = true ] && [ "$(echo $m | jq -r .profile_name)" = "Lagertest $SUF" ]' "$m"
ok "/me: skjulte menupunkter fra profilen" '[ "$(echo $m | jq -c ".hidden_menus|sort")" = "[\"invoices\",\"pos\"]" ]' "$m"
r=$(code $T -X POST $B/api/supplier-returns -d '{}'); ok "med profil: rettigheden virker på serveren" '! grep -q "mangler rettigheden" /tmp/body' "$(cat /tmp/body)"
g=$(curl -s -b $S $B/api/users/$U/permissions); ok "rettighedsliste viser 'fra profil'" '[ "$(echo $g | jq ".[]|select(.permission==\"inventory.adjust\")|.from_profile")" = true ] && [ "$(echo $g | jq ".[]|select(.permission==\"reports.view\")|.allowed")" = true ]' "$g"
r=$(code $S -X PUT $B/api/users/$U/permissions -d '{"permissions":["hack.all"]}'); ok "ukendt rettighed på bruger afvises" '[ "$r" = 400 ]' "$(cat /tmp/body)"
u=$(curl -s -b $S $B/api/users); ok "brugerlisten viser profilnavn" '[ "$(echo $u | jq -r ".[]|select(.id==$U)|.profile_name")" = "Lagertest $SUF" ]' ""
r=$(code $S -X DELETE $B/api/permission-profiles/$P); ok "profil i brug kan ikke slettes" '[ "$r" = 409 ]' "$(cat /tmp/body)"
r=$(code $S -X PUT $B/api/permission-profiles/$P -d "{\"name\":\"Lagertest $SUF\",\"permissions\":[],\"hidden_menus\":[\"pos\"]}"); ok "profil ændret (rettighed fjernet)" '[ "$r" = 200 ]' "$(cat /tmp/body)"
r=$(code $T -X POST $B/api/supplier-returns -d '{}'); ok "ændringen slår igennem med det samme" '[ "$r" = 403 ] && grep -q "mangler rettigheden" /tmp/body' "$r"
code $S -X PUT $B/api/users/$U/permissions -d '{"profile_id":null,"permissions":[]}' >/dev/null
r=$(code $S -X DELETE $B/api/permission-profiles/$P); ok "ubrugt profil slettet" '[ "$r" = 204 ]' "$r"
m=$(curl -s -b $T $B/api/me); ok "uden profil: ingen skjulte menupunkter" '[ "$(echo $m | jq ".hidden_menus|length")" = 0 ]' "$m"
echo "RESULTAT: $pass OK, $failn fejl"
