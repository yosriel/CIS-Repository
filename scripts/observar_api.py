#!/usr/bin/env python3
"""Toma dos muestras de métricas protegidas de NovaBank y produce un resumen seguro."""
import json
import os
import re
import sys
import time
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

BASE = os.getenv("API_BASE_URL", "").rstrip("/")
TOKEN = os.getenv("MONITORING_TOKEN", "")
NOMBRE_METRICA = re.compile(r"^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{(.*?)\})?\s+([-+0-9.eE]+|NaN|[+-]?Inf)(?:\s|$)")
ESTADO = re.compile(r'(?:^|,)status="([1-5][0-9]{2})"(?:,|$)')


class SinRedirecciones(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


CLIENTE_HTTP = build_opener(SinRedirecciones())


def leer_muestra():
    if not BASE or not TOKEN:
        raise RuntimeError("API_BASE_URL y MONITORING_TOKEN son necesarios")
    destino = urlsplit(BASE)
    local = destino.hostname in {"127.0.0.1", "localhost", "::1"}
    if not destino.hostname or (destino.scheme != "https" and not (destino.scheme == "http" and local)):
        raise RuntimeError("La URL de monitoreo remoto debe usar HTTPS")
    solicitud = Request(
        f"{BASE}/internal/metrics",
        headers={"Authorization": f"Bearer {TOKEN}", "Accept": "text/plain"},
    )
    with CLIENTE_HTTP.open(solicitud, timeout=15) as respuesta:
        if respuesta.status != 200:
            raise RuntimeError("La API de métricas no respondió correctamente")
        contenido = respuesta.read().decode("utf-8")

    metricas = {}
    for linea in contenido.splitlines():
        coincidencia = NOMBRE_METRICA.match(linea)
        if not coincidencia:
            continue
        nombre, etiquetas, valor = coincidencia.groups()
        metricas.setdefault(nombre, []).append((etiquetas or "", float(valor)))
    obligatorias = (
        "process_cpu_user_seconds_total",
        "process_cpu_system_seconds_total",
        "process_resident_memory_bytes",
        "process_filesystem_size_bytes",
        "process_filesystem_available_bytes",
        "http_requests_total",
        "http_request_duration_seconds_sum",
        "http_request_duration_seconds_count",
    )
    faltantes = [nombre for nombre in obligatorias if not metricas.get(nombre)]
    if faltantes:
        raise RuntimeError("Faltan series del monitor: " + ", ".join(faltantes))
    return time.monotonic(), metricas


def unica(metricas, nombre):
    return max(valor for _, valor in metricas[nombre])


def construir_resumen(primera, segunda):
    inicio, anterior = primera
    fin, actual = segunda
    lapso = max(fin - inicio, 0.001)
    cpu = sum(unica(actual, nombre) - unica(anterior, nombre) for nombre in (
        "process_cpu_user_seconds_total", "process_cpu_system_seconds_total"
    ))
    tamano = unica(actual, "process_filesystem_size_bytes")
    disponible = unica(actual, "process_filesystem_available_bytes")
    solicitudes_por_estado = {}
    for etiquetas, valor in actual["http_requests_total"]:
        estado = ESTADO.search(etiquetas)
        codigo = estado.group(1) if estado else "desconocido"
        solicitudes_por_estado[codigo] = solicitudes_por_estado.get(codigo, 0) + int(valor)
    duracion_total = sum(valor for _, valor in actual["http_request_duration_seconds_sum"])
    cantidad = sum(valor for _, valor in actual["http_request_duration_seconds_count"])
    resumen = {
        "utc": datetime.now(timezone.utc).isoformat(),
        "ventana_segundos": round(lapso, 2),
        "cpu_proceso_nucleos_promedio": round(max(cpu, 0) / lapso, 6),
        "cpu_proceso_porcentaje_de_un_nucleo": round(max(cpu, 0) / lapso * 100, 2),
        "memoria_residente_mib": round(unica(actual, "process_resident_memory_bytes") / 1024**2, 2),
        "filesystem_tamano_mib": round(tamano / 1024**2, 2),
        "filesystem_disponible_mib": round(disponible / 1024**2, 2),
        "filesystem_ocupado_porcentaje": round(100 * (tamano - disponible) / tamano, 2) if tamano else None,
        "solicitudes_http_por_estado_desde_inicio": solicitudes_por_estado,
        "latencia_media_ms_desde_inicio": round(duracion_total / cantidad * 1000, 2) if cantidad else None,
        "fuente": "GET /internal/metrics; no incluye etiquetas con datos de clientes",
    }
    umbrales = {
        "cpu_proceso_nucleos_promedio_maximo": float(os.getenv("MONITORING_MAX_CPU_CORES", "0.135")),
        "memoria_residente_mib_maxima": float(os.getenv("MONITORING_MAX_MEMORY_MIB", "460.8")),
        "filesystem_disponible_mib_minimo": float(os.getenv("MONITORING_MIN_DISK_FREE_MIB", "50")),
    }
    alertas = []
    if resumen["cpu_proceso_nucleos_promedio"] > umbrales["cpu_proceso_nucleos_promedio_maximo"]:
        alertas.append("CPU promedio del proceso por encima del umbral")
    if resumen["memoria_residente_mib"] > umbrales["memoria_residente_mib_maxima"]:
        alertas.append("memoria residente por encima del 90 % de 512 MiB")
    if resumen["filesystem_disponible_mib"] < umbrales["filesystem_disponible_mib_minimo"]:
        alertas.append("espacio del filesystem por debajo de 50 MiB")
    resumen["umbrales"] = umbrales
    resumen["alertas"] = alertas
    return resumen


def main():
    try:
        primera = leer_muestra()
        time.sleep(max(5, int(os.getenv("METRICS_SAMPLE_SECONDS", "15"))))
        segunda = leer_muestra()
        resultado = construir_resumen(primera, segunda)
    except (HTTPError, URLError, TimeoutError, RuntimeError, ValueError) as error:
        print(f"No se pudo recoger telemetría de NovaBank: {error}", file=sys.stderr)
        raise SystemExit(1)

    print(json.dumps(resultado, ensure_ascii=False, indent=2))
    resumen = [
        "### Métricas de aplicación de NovaBank",
        "",
        "| Recurso | Medición |",
        "|---|---:|",
        f"| CPU medio del proceso | {resultado['cpu_proceso_nucleos_promedio']} núcleos ({resultado['cpu_proceso_porcentaje_de_un_nucleo']} % de un núcleo) |",
        f"| Memoria residente | {resultado['memoria_residente_mib']} MiB |",
        f"| Filesystem disponible | {resultado['filesystem_disponible_mib']} MiB de {resultado['filesystem_tamano_mib']} MiB |",
        f"| Filesystem ocupado | {resultado['filesystem_ocupado_porcentaje']} % |",
        f"| Solicitudes por estado | `{json.dumps(resultado['solicitudes_http_por_estado_desde_inicio'], ensure_ascii=False, sort_keys=True)}` |",
        f"| Latencia media desde inicio | {resultado['latencia_media_ms_desde_inicio']} ms |",
        f"| Ventana de CPU | {resultado['ventana_segundos']} s |",
        f"| Resultado | {'ALERTA: ' + '; '.join(resultado['alertas']) if resultado['alertas'] else 'Dentro de los umbrales observados'} |",
        "",
        "Los contadores de solicitudes y latencia se reinician cuando se reinicia el proceso.",
    ]
    ruta_resumen = os.getenv("GITHUB_STEP_SUMMARY")
    if ruta_resumen:
        with open(ruta_resumen, "a", encoding="utf-8") as archivo:
            archivo.write("\n".join(resumen) + "\n")
    if resultado["alertas"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
