#!/bin/sh
set -eu

backup_root="${1:-./backups}"
stamp="$(date +%Y%m%d-%H%M%S)"
target="$backup_root/$stamp"
mkdir -p "$target"

docker compose -p servicepartner-csm exec -T db pg_dump -U servicepartner -d servicepartner -Fc > "$target/database.dump"
docker run --rm -v servicepartner-csm_uploads:/source:ro -v "$(cd "$target" && pwd):/backup" alpine tar -czf /backup/uploads.tar.gz -C /source .
sha256sum "$target/database.dump" "$target/uploads.tar.gz" > "$target/SHA256SUMS"
printf '%s\n' "$target"
