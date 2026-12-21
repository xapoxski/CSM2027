#!/bin/sh
set -eu

backup_dir="${1:-}"
confirmation="${2:-}"
if [ -z "$backup_dir" ] || [ "$confirmation" != "RESTORE-CSM" ]; then
  echo "Brug: scripts/restore.sh <backupmappe> RESTORE-CSM" >&2
  exit 2
fi
test -f "$backup_dir/database.dump"
test -f "$backup_dir/uploads.tar.gz"
(cd "$backup_dir" && sha256sum -c SHA256SUMS)

# Projekt og dokumentvolume: produktion som standard. Lokal test: CSM_PROJECT=csm2026-local
project="${CSM_PROJECT:-servicepartner-csm}"
compose_file="${CSM_COMPOSE_FILE:-docker-compose.yml}"
[ "$project" = "csm2026-local" ] && compose_file="${CSM_COMPOSE_FILE:-docker-compose.local.yml}"
docker compose -f "$compose_file" -p "$project" stop app backup >/dev/null 2>&1 || true
docker compose -f "$compose_file" -p "$project" exec -T db pg_restore -U servicepartner -d servicepartner --clean --if-exists --no-owner < "$backup_dir/database.dump"
docker run --rm -v "${project}_uploads":/target -v "$(cd "$backup_dir" && pwd):/backup:ro" alpine sh -c 'find /target -mindepth 1 -delete && tar -xzf /backup/uploads.tar.gz -C /target'
docker compose -f "$compose_file" -p "$project" start app backup >/dev/null 2>&1 || true
echo "CSM-database og dokumentvolume er gendannet."
