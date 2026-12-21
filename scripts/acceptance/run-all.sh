#!/bin/bash
# Accepttest af CSM-udvidelserne mod en KØRENDE TESTINSTALLATION.
# OBS: Scriptene opretter testbrugere, -sager, -partnere og -opslag. Kør dem aldrig mod produktion.
#
# Standard: lokal Docker-installation (docker-compose.local.yml) på http://localhost:8090
#   cd <repo> && bash scripts/acceptance/run-all.sh
# Andre værdier:
#   CSM_URL=http://localhost:3000 CSM_ADMIN_PASSWORD=... CSM_PSQL="psql -h localhost -U servicepartner servicepartner -tAc" bash scripts/acceptance/run-all.sh
# Kræver: bash, curl, jq
cd "$(dirname "$0")"
total_ok=0; total_fail=0
for t in partner company logistics transfer cases flows bulletins vankit saved supplier-returns store-scope profiles worklist quote-pdf no-insurance mail-attachments labels operations business economic; do
  out=$(bash ./$t.sh 2>&1)
  line=$(echo "$out" | grep -E "^RESULTAT" | tail -1)
  printf "%-17s %s\n" "$t" "${line:-(intet resultat – se output nedenfor)}"
  echo "$out" | grep -E "FEJL" | sed 's/^/           /'
  ok=$(echo "$line" | grep -oE "[0-9]+ OK" | grep -oE "[0-9]+"); fail=$(echo "$line" | grep -oE "[0-9]+ fejl" | grep -oE "[0-9]+")
  total_ok=$((total_ok + ${ok:-0})); total_fail=$((total_fail + ${fail:-1}))
done
echo "-----------------------------------------"
echo "I ALT: $total_ok OK, $total_fail fejl"
[ "$total_fail" = 0 ]
