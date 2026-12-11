"""Comprueba alerta, recuperación y restauración dentro del Compose de CIS."""
import json
import secrets
import subprocess
import tempfile
import time
from pathlib import Path

from verificar import API, MAIL, correo_nuevo, mensajes, solicitar

RAIZ = Path(__file__).resolve().parents[1]
COMPOSE = ["docker", "compose", "--env-file", ".env.laboratorio"]
PSQL = ["exec", "-T", "postgres", "psql", "-XAt", "-v", "ON_ERROR_STOP=1", "-U", "novabank"]
RESUMEN = (
    "SELECT (SELECT count(*) FROM _prisma_migrations),"
    "(SELECT count(*) FROM usuarios),(SELECT count(*) FROM proveedores_servicio)"
)


def docker(*args, entrada=None):
    resultado = subprocess.run(
        [*COMPOSE, *args], cwd=RAIZ, stdin=entrada, stdout=subprocess.PIPE,
        stderr=subprocess.PIPE, timeout=65,
    )
    if resultado.returncode:
        raise RuntimeError(f"Falló Docker Compose en {' '.join(args[:3])}")
    return resultado.stdout


def esperar(validar, segundos=35):
    limite = time.monotonic() + segundos
    while time.monotonic() < limite:
        try:
            return validar()
        except (OSError, RuntimeError):
            time.sleep(0.5)
    raise RuntimeError("Se agotó el tiempo de espera del laboratorio")


def restaurar():
    destino = "cis_restore_" + secrets.token_hex(6)
    esperado = docker(*PSQL, "-d", "novabank_lab", "-c", RESUMEN).strip()
    with tempfile.TemporaryFile() as respaldo:
        respaldo.write(docker("exec", "-T", "postgres", "pg_dump",
                             "-U", "novabank", "-Fc", "novabank_lab"))
        respaldo.seek(0)
        docker(*PSQL, "-d", "postgres", "-c", f"CREATE DATABASE {destino}")
        inicio = time.monotonic()
        try:
            docker("exec", "-T", "postgres", "pg_restore", "--exit-on-error", "--no-owner",
                   "--single-transaction", "-U", "novabank", "-d", destino, entrada=respaldo)
            obtenido = docker(*PSQL, "-d", destino, "-c", RESUMEN).strip()
            if esperado != obtenido:
                raise RuntimeError("La restauración cambió los conteos esperados")
            migraciones, cuentas, proveedores = map(int, obtenido.split(b"|"))
            return {
                "segundos": round(time.monotonic() - inicio, 3),
                "migraciones": migraciones,
                "usuarios": cuentas,
                "proveedores": proveedores,
            }
        finally:
            docker(*PSQL, "-d", "postgres", "-c", f"DROP DATABASE {destino}")


def comprobar_alerta():
    correo = "equipo@novabank.test"
    vistos = {mensaje["ID"] for mensaje in mensajes(correo)}
    solicitar(API, "/health/db")
    docker("stop", "postgres")
    parada = time.monotonic()
    try:
        esperar(lambda: solicitar(API, "/health/db", estado=503))
        solicitar(API, "/health")
        deteccion = round(time.monotonic() - parada, 3)
        alerta = esperar(lambda: correo_nuevo(correo, vistos), 65)
        if "NovaBankNoDisponible" not in alerta["Subject"]:
            raise RuntimeError("No se recibió la alerta de NovaBank")
        alerta_s = round(time.monotonic() - parada, 3)
    finally:
        reinicio = time.monotonic()
        docker("start", "postgres")
        esperar(lambda: solicitar(API, "/health/db"))
    recuperacion = round(time.monotonic() - reinicio, 3)
    resuelta = esperar(lambda: correo_nuevo(correo, vistos), 50)
    if "RESOLVED" not in resuelta["Subject"]:
        raise RuntimeError("No se recibió una alerta resuelta")
    return {
        "deteccion_segundos": deteccion,
        "alerta_buzon_segundos": alerta_s,
        "recuperacion_segundos_desde_reinicio": recuperacion,
        "alerta_recibida": True,
        "resolucion_recibida": True,
    }


if __name__ == "__main__":
    print(json.dumps({"restauracion": restaurar(), "monitoreo": comprobar_alerta()}, indent=2))
