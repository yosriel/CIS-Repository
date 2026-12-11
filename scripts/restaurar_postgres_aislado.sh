#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${RESTORE_DUMP_PATH:?Indica el artefacto cifrado de respaldo}"
: "${RESTORE_AGE_IDENTITY_FILE:?Indica la ruta temporal a la identidad privada age}"
: "${RESTORE_TARGET_DATABASE_URL:?Configura el destino PostgreSQL aislado}"
: "${RESTORE_CONFIRMATION:?Confirma RESTORE_TO_EMPTY_ISOLATED_DATABASE}"

if [[ "$RESTORE_CONFIRMATION" != "RESTORE_TO_EMPTY_ISOLATED_DATABASE" ]]; then
  echo "La restauración exige confirmación explícita del destino aislado." >&2
  exit 2
fi
if [[ ! -s "$RESTORE_DUMP_PATH" || ! -s "$RESTORE_AGE_IDENTITY_FILE" ]]; then
  echo "No se encontró el respaldo cifrado o la identidad privada." >&2
  exit 2
fi
if ! command -v pg_restore >/dev/null || ! command -v psql >/dev/null || ! command -v age >/dev/null; then
  echo "Se requieren pg_restore, psql y age en el entorno de ejecución." >&2
  exit 2
fi

python3 - <<'PY'
import os
from urllib.parse import unquote, urlsplit

try:
    destino = urlsplit(os.environ["RESTORE_TARGET_DATABASE_URL"])
    base = unquote(destino.path.removeprefix("/"))
except ValueError:
    raise SystemExit("La URL de destino no es válida.")
if destino.scheme not in {"postgres", "postgresql"} or not destino.hostname or not base:
    raise SystemExit("El destino debe ser una conexión PostgreSQL con base de datos explícita.")
if "restore" not in base.lower() and "restaur" not in base.lower():
    raise SystemExit("El nombre de la base destino debe contener restore/restaur para evitar sobrescribir producción.")
origen = os.getenv("NEON_DATABASE_URL")
if origen:
    try:
        host_origen = urlsplit(origen).hostname
    except ValueError:
        raise SystemExit("La conexión de origen no es válida.")
    if host_origen and host_origen == destino.hostname:
        raise SystemExit("El destino debe pertenecer a una rama/host aislado del origen.")
PY

python3 scripts/postgres_cli.py check-empty
export PGCONNECT_TIMEOUT=15
age --decrypt --identity "$RESTORE_AGE_IDENTITY_FILE" "$RESTORE_DUMP_PATH" \
  | python3 scripts/postgres_cli.py restore

migraciones=$(python3 scripts/postgres_cli.py verify)
if [[ ! "$migraciones" =~ ^[1-9][0-9]*$ ]]; then
  echo "La restauración no encontró migraciones completadas de Prisma." >&2
  exit 1
fi
printf 'Restauración aislada verificada: %s migraciones completadas.\n' "$migraciones"
