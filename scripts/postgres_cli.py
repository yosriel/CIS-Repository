#!/usr/bin/env python3
"""Ejecuta pg_dump/pg_restore/psql desde una URL sin exponerla en argv."""
import os
import subprocess
import sys
from urllib.parse import parse_qs, unquote, urlsplit


def conexion(variable):
    valor = os.getenv(variable, "")
    try:
        url = urlsplit(valor)
        host, puerto = url.hostname, url.port
    except ValueError as error:
        raise ValueError(f"{variable} no contiene una URL PostgreSQL válida") from error
    base = unquote(url.path.removeprefix("/"))
    usuario = unquote(url.username or "")
    clave = unquote(url.password or "")
    if url.scheme not in {"postgres", "postgresql"} or not host or not base or not usuario or not clave:
        raise ValueError(f"{variable} debe indicar host, base de datos, usuario y contraseña")

    consulta = parse_qs(url.query, keep_blank_values=True)
    parametros = {nombre: valores[-1] for nombre, valores in consulta.items() if valores}
    local = host.lower() in {"localhost", "127.0.0.1", "::1"}
    sslmode = parametros.get("sslmode", "require" if not local else "prefer")
    if not local and sslmode not in {"require", "verify-ca", "verify-full"}:
        raise ValueError(f"{variable} debe exigir TLS para destinos remotos")
    if variable == "RESTORE_TARGET_DATABASE_URL" and not local:
        origen = os.getenv("NEON_DATABASE_URL", "")
        if origen:
            try:
                host_origen = urlsplit(origen).hostname
            except ValueError as error:
                raise ValueError("NEON_DATABASE_URL no es válida") from error
            if host_origen == host:
                raise ValueError("la restauración requiere un host de destino aislado del origen")

    entorno = os.environ.copy()
    entorno.update({
        "PGPASSWORD": clave,
        "PGSSLMODE": sslmode,
        "PGCONNECT_TIMEOUT": "15",
    })
    if parametros.get("channel_binding"):
        entorno["PGCHANNELBINDING"] = parametros["channel_binding"]
    if parametros.get("sslrootcert"):
        entorno["PGSSLROOTCERT"] = unquote(parametros["sslrootcert"])
    if parametros.get("application_name"):
        entorno["PGAPPNAME"] = parametros["application_name"]

    argumentos = ["--host", host, "--port", str(puerto or 5432), "--username", usuario, "--dbname", base]
    return argumentos, entorno


def ejecutar(operacion):
    if operacion == "dump":
        variable = "NEON_DATABASE_URL"
        programa = ["pg_dump", "--no-password", "--format=custom", "--no-owner", "--no-acl"]
        stdin = None
    elif operacion == "restore":
        variable = "RESTORE_TARGET_DATABASE_URL"
        programa = ["pg_restore", "--no-password", "--format=custom", "--exit-on-error",
                    "--single-transaction", "--no-owner", "--no-acl"]
        stdin = sys.stdin.buffer
    elif operacion == "verify":
        variable = "RESTORE_TARGET_DATABASE_URL"
        programa = ["psql", "--no-psqlrc", "--no-password", "--tuples-only", "--no-align",
                    "--set=ON_ERROR_STOP=1", "--command",
                    "SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL"]
        stdin = None
    elif operacion == "check-empty":
        variable = "RESTORE_TARGET_DATABASE_URL"
        programa = ["psql", "--no-psqlrc", "--no-password", "--tuples-only", "--no-align",
                    "--set=ON_ERROR_STOP=1", "--command",
                    "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
                    "WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') "
                    "AND n.nspname NOT LIKE 'pg_toast%' AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')"]
        stdin = None
    else:
        raise ValueError("Operación PostgreSQL desconocida")

    argumentos, entorno = conexion(variable)
    resultado = subprocess.run(
        [*programa, *argumentos], env=entorno, stdin=stdin, check=True,
        capture_output=operacion == "check-empty", text=operacion == "check-empty",
    )
    if operacion == "check-empty" and resultado.stdout.strip() != "0":
        raise ValueError("La base de datos destino no está vacía; se canceló la restauración")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Indica dump, restore o verify")
    try:
        ejecutar(sys.argv[1])
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        print(f"Falló la operación PostgreSQL ({type(error).__name__}). Revisa la conexión y el destino aislado.", file=sys.stderr)
        raise SystemExit(1)
