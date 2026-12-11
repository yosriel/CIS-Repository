#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${NEON_DATABASE_URL:?Configura NEON_DATABASE_URL como secreto; no lo escribas en el repositorio}"
: "${BACKUP_AGE_RECIPIENT:?Configura BACKUP_AGE_RECIPIENT con el destinatario público de age}"
: "${BACKUP_OUTPUT_DIR:?Configura BACKUP_OUTPUT_DIR con un directorio temporal}"

if ! command -v pg_dump >/dev/null || ! command -v age >/dev/null; then
  echo "Se requieren pg_dump y age en el entorno de ejecución." >&2
  exit 2
fi
if [[ ! "$BACKUP_AGE_RECIPIENT" =~ ^age1[0-9a-z]{50,}$ ]]; then
  echo "BACKUP_AGE_RECIPIENT no tiene el formato público esperado de age." >&2
  exit 2
fi

mkdir -p "$BACKUP_OUTPUT_DIR"
chmod 700 "$BACKUP_OUTPUT_DIR"
fecha=$(date -u +%Y%m%dT%H%M%SZ)
ejecucion=${GITHUB_RUN_ID:-local-$$}
salida="$BACKUP_OUTPUT_DIR/novabank-postgres-${fecha}-${ejecucion}.dump.age"
temporal_dir=$(mktemp -d "$BACKUP_OUTPUT_DIR/.respaldo-en-progreso.XXXXXX")
temporal="$temporal_dir/respaldo.dump.age"
trap 'rm -rf "$temporal_dir"' EXIT

export PGCONNECT_TIMEOUT=15
python3 scripts/postgres_cli.py dump \
  | age --encrypt --recipient "$BACKUP_AGE_RECIPIENT" --output "$temporal"

bytes=$(stat -c '%s' "$temporal")
maximo=${MAX_BACKUP_BYTES:-52428800}
if [[ ! "$maximo" =~ ^[0-9]+$ ]]; then
  echo "MAX_BACKUP_BYTES debe ser un entero positivo." >&2
  exit 2
fi
if (( bytes == 0 || bytes > maximo )); then
  echo "El respaldo cifrado está vacío o supera el límite configurado de almacenamiento." >&2
  exit 1
fi

chmod 600 "$temporal"
mv "$temporal" "$salida"
rm -rf "$temporal_dir"
trap - EXIT
printf 'Respaldo cifrado creado: %s (%s bytes)\n' "$(basename "$salida")" "$bytes"
