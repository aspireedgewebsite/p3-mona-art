#!/bin/sh
set -eu
umask 077
mkdir -p backups
output="backups/mona-$(date -u +%Y%m%dT%H%M%SZ).dump"
docker compose --env-file .env -f docker/production.yml exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$output.part"
mv "$output.part" "$output"
printf '%s\n' "$output"
