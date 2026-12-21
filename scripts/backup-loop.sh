#!/bin/sh
# Automatisk natlig backup af CSM (kører i backup-tjenesten i docker-compose).
# Laver hver nat kl. BACKUP_TIME (standard 02:30) en mappe i /backups/<dato-tid>/ med:
#   database.dump    (pg_dump -Fc)    uploads.tar.gz (dokumenter/billeder)    SHA256SUMS
# Samme format som scripts/backup.sh, så scripts/restore.sh kan gendanne den.
# Sletter backups ældre end BACKUP_KEEP_DAYS (standard 14). Skriver /backups/last-status.json,
# som CSM viser under Indstillinger › Drift.
# Miljø: PGHOST PGUSER PGPASSWORD PGDATABASE, BACKUP_TIME, BACKUP_KEEP_DAYS, UPLOADS_DIR (standard /uploads)
# BACKUP_RUN_ONCE=1 laver én backup med det samme og stopper (til test).
set -u
BACKUP_DIR="${BACKUP_DIR:-/backups}"
UPLOADS_DIR="${UPLOADS_DIR:-/uploads}"
BACKUP_TIME="${BACKUP_TIME:-02:30}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
mkdir -p "$BACKUP_DIR"

iso_now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
write_status() { # $1=ok(true/false) $2=dir $3=fejl $4=started
  db_bytes=0; up_bytes=0
  [ -f "$2/database.dump" ] && db_bytes=$(wc -c < "$2/database.dump" | tr -d ' ')
  [ -f "$2/uploads.tar.gz" ] && up_bytes=$(wc -c < "$2/uploads.tar.gz" | tr -d ' ')
  kept=$(find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '20*' | wc -l | tr -d ' ')
  err=$(printf '%s' "$3" | tr '"\\\n' "'/ " | cut -c1-300)
  printf '{"ok":%s,"started_at":"%s","finished_at":"%s","folder":"%s","database_bytes":%s,"uploads_bytes":%s,"kept":%s,"keep_days":%s,"error":"%s"}\n' \
    "$1" "$4" "$(iso_now)" "$(basename "$2")" "$db_bytes" "$up_bytes" "$kept" "$KEEP_DAYS" "$err" > "$BACKUP_DIR/last-status.json.tmp"
  mv "$BACKUP_DIR/last-status.json.tmp" "$BACKUP_DIR/last-status.json"
}
run_backup() {
  started=$(iso_now)
  target="$BACKUP_DIR/$(date +%Y%m%d-%H%M%S)"
  mkdir -p "$target"
  if ! pg_dump -Fc -f "$target/database.dump" 2> "$target/error.log"; then
    write_status false "$target" "pg_dump fejlede: $(cat "$target/error.log")" "$started"; return 1
  fi
  if [ -d "$UPLOADS_DIR" ]; then
    if ! tar -czf "$target/uploads.tar.gz" -C "$UPLOADS_DIR" . 2>> "$target/error.log"; then
      write_status false "$target" "tar af dokumenter fejlede: $(cat "$target/error.log")" "$started"; return 1
    fi
  else
    tar -czf "$target/uploads.tar.gz" -T /dev/null
  fi
  (cd "$target" && sha256sum database.dump uploads.tar.gz > SHA256SUMS)
  rm -f "$target/error.log"
  # Oprydning: slet backupmapper ældre end KEEP_DAYS, men behold altid de 3 nyeste
  total=$(find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '20*' | wc -l | tr -d ' ')
  for old in $(find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '20*' -mtime +"$KEEP_DAYS" | sort); do
    [ "$total" -le 3 ] && break
    rm -rf "$old"; total=$((total - 1))
  done
  write_status true "$target" "" "$started"
  echo "$(date '+%F %T') backup OK: $target"
}

if [ "${BACKUP_RUN_ONCE:-0}" = "1" ]; then run_backup; exit $?; fi
echo "CSM-backup kører – dagligt kl. $BACKUP_TIME, gemmer $KEEP_DAYS dage i $BACKUP_DIR"
# Første backup med det samme, hvis der ikke er lavet en inden for det sidste døgn
if [ -z "$(find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '20*' -mtime -1 2>/dev/null | head -1)" ]; then
  sleep 20; run_backup || true
fi
last_day=""
while true; do
  now_hm=$(date +%H:%M); today=$(date +%F)
  if [ "$now_hm" = "$BACKUP_TIME" ] && [ "$today" != "$last_day" ]; then
    run_backup || true
    last_day="$today"
  fi
  sleep 30
done
