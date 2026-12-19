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

docker compose -p servicepartner-csm exec -T db pg_restore -U servicepartner -d servicepartner --clean --if-exists --no-owner < "$backup_dir/database.dump"
docker run --rm -v servicepartner-csm_uploads:/target -v "$(cd "$backup_dir" && pwd):/backup:ro" alpine sh -c 'find /target -mindepth 1 -delete && tar -xzf /backup/uploads.tar.gz -C /target'
echo "CSM-database og dokumentvolume er gendannet."
