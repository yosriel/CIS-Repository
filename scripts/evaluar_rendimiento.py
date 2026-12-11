#!/usr/bin/env python3
"""Carga escalonada y estrés acotado contra GET /health/db; nunca muta cuentas."""
import concurrent.futures
import json
import math
import os
import statistics
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

URL = os.getenv("API_URL", "http://127.0.0.1:3300/health/db")
NIVELES = ((1, 60), (5, 60), (10, 60), (20, 60), (40, 120))
UMBRAL_P95_MS = 1000
TIMEOUT_SEGUNDOS = 20


def percentil(valores, p):
    ordenados = sorted(valores)
    return ordenados[max(0, math.ceil(p * len(ordenados)) - 1)]


def solicitar(_):
    inicio = time.perf_counter()
    try:
        consulta = urllib.request.Request(URL, headers={"User-Agent": "CIS-Rubrica-Load/1.0"})
        with urllib.request.urlopen(consulta, timeout=TIMEOUT_SEGUNDOS) as respuesta:
            respuesta.read(256)
            codigo = respuesta.status
    except urllib.error.HTTPError as error:
        codigo = error.code
    except Exception as error:  # No guarda texto de errores ni respuestas con posibles datos.
        codigo = type(error).__name__
    return (time.perf_counter() - inicio) * 1000, codigo


def recursos_host():
    memoria = {}
    for linea in Path("/proc/meminfo").read_text(encoding="ascii").splitlines():
        nombre, valor = linea.split(":", 1)
        memoria[nombre] = int(valor.split()[0]) * 1024
    return {"cpu_logico": os.cpu_count(), "memoria_total_bytes": memoria.get("MemTotal"),
            "memoria_disponible_bytes": memoria.get("MemAvailable")}


def ejecutar():
    try:
        destino = urlsplit(URL)
        host = destino.hostname
    except ValueError as error:
        raise RuntimeError("API_URL no es una URL válida") from error
    local = host in {"127.0.0.1", "localhost", "::1"}
    remoto = not local
    if destino.scheme not in {"http", "https"} or not host:
        raise RuntimeError("API_URL debe ser una URL HTTP(S) completa")
    if remoto and os.getenv("ALLOW_REMOTE_LOAD") != "1":
        raise RuntimeError("Para cargar un host remoto configura ALLOW_REMOTE_LOAD=1 y una URL de ensayo autorizada")
    if remoto and destino.scheme != "https":
        raise RuntimeError("Las pruebas remotas requieren HTTPS")
    if destino.path != "/health/db" or destino.query or destino.fragment:
        raise RuntimeError("La prueba se limita a GET /health/db")

    calentamiento = [solicitar(i) for i in range(3)]
    niveles = []
    for concurrencia, cantidad in NIVELES:
        inicio = time.perf_counter()
        with concurrent.futures.ThreadPoolExecutor(max_workers=concurrencia) as ejecutor:
            respuestas = list(ejecutor.map(solicitar, range(cantidad)))
        transcurrido = time.perf_counter() - inicio
        latencias = [muestra[0] for muestra in respuestas]
        correctas = sum(muestra[1] == 200 for muestra in respuestas)
        exito = correctas / len(respuestas)
        p95 = percentil(latencias, .95)
        objetivo_latencia = p95 < UMBRAL_P95_MS
        niveles.append({
            "concurrencia": concurrencia, "solicitudes": cantidad, "http_200": correctas,
            "errores": cantidad - correctas, "tasa_exito_porcentaje": round(100 * exito, 2),
            "p50_ms": round(statistics.median(latencias), 2), "p95_ms": round(p95, 2),
            "p99_ms": round(percentil(latencias, .99), 2), "maximo_ms": round(max(latencias), 2),
            "respuestas_por_segundo": round(cantidad / transcurrido, 2),
            "umbral_exito_99_por_ciento": exito >= .99,
            "umbral_p95_menor_1s": objetivo_latencia,
            "evaluacion": "cumple" if exito >= .99 and objetivo_latencia else "excede el umbral interno",
            "tipos_de_error": sorted({str(muestra[1]) for muestra in respuestas if muestra[1] != 200}),
        })

    etapa_20 = next(nivel for nivel in niveles if nivel["concurrencia"] == 20)
    etapa_40 = next(nivel for nivel in niveles if nivel["concurrencia"] == 40)
    resultado = {
        "utc": datetime.now(timezone.utc).isoformat(), "endpoint": URL,
        "metodo": "GET", "entorno": "remoto autorizado" if remoto else "local",
        "nota": "Evalúa health/DB, no rutas de negocio ni pagos.",
        "calentamiento_http_200": sum(muestra[1] == 200 for muestra in calentamiento),
        "generador": recursos_host(), "niveles": niveles,
        "cola_o_limite_de_capacidad_observado": (
            etapa_40["p95_ms"] > etapa_20["p95_ms"] * 2
            or etapa_40["respuestas_por_segundo"] < etapa_20["respuestas_por_segundo"]
        ),
    }
    destino = Path(os.getenv("LOAD_RESULT_PATH", "laboratorio/artefactos/rendimiento.json"))
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(json.dumps(resultado, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(resultado, ensure_ascii=False, indent=2))
    return any(nivel["evaluacion"] != "cumple" for nivel in niveles)


if __name__ == "__main__":
    try:
        raise SystemExit(2 if ejecutar() else 0)
    except (OSError, RuntimeError, ValueError) as error:
        print(f"No se pudo ejecutar la carga: {error}", file=sys.stderr)
        raise SystemExit(1)
