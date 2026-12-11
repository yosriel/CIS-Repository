#!/usr/bin/env python3
"""Comprueba y resume telemetría de proceso y recursos de Docker desde Prometheus."""
import json
import os
import sys
import time
from datetime import datetime, timezone
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import urlopen

PROMETHEUS = os.getenv("PROMETHEUS_URL", "http://127.0.0.1:9090").rstrip("/")
CONSULTAS = {
    "api": 'up{job="novabank_api"}',
    "proceso_cpu_usuario": 'process_cpu_user_seconds_total{job="novabank_api"}',
    "proceso_cpu_sistema": 'process_cpu_system_seconds_total{job="novabank_api"}',
    "proceso_memoria_residente": 'process_resident_memory_bytes{job="novabank_api"}',
    "filesystem_disponible": 'process_filesystem_available_bytes{job="novabank_api"}',
    "filesystem_tamano": 'process_filesystem_size_bytes{job="novabank_api"}',
    "contenedores": 'up{job="container_resources"}',
    "contenedor_cpu": 'container_cpu_usage_seconds_total{container_label_com_docker_compose_service="api"}',
    "contenedor_memoria": 'container_memory_working_set_bytes{container_label_com_docker_compose_service="api"}',
    "contenedor_disco": 'container_fs_usage_bytes{container_label_com_docker_compose_service="api"}',
    "contenedor_red_rx": 'container_network_receive_bytes_total{container_label_com_docker_compose_service="api"}',
    "contenedor_red_tx": 'container_network_transmit_bytes_total{container_label_com_docker_compose_service="api"}',
    "solicitudes_http": 'http_requests_total{job="novabank_api"}',
}
DISCO_DEL_CONTENEDOR = "contenedor_disco"


def consultar(expr):
    url = f"{PROMETHEUS}/api/v1/query?{urlencode({'query': expr})}"
    with urlopen(url, timeout=5) as respuesta:
        cuerpo = json.load(respuesta)
    if cuerpo.get("status") != "success":
        raise RuntimeError("Prometheus rechazó una consulta de métricas")
    return cuerpo.get("data", {}).get("result", [])


def tomar_muestra():
    return {nombre: consultar(expr) for nombre, expr in CONSULTAS.items()}


def asegurar_muestra(muestras):
    # Some Docker storage backends omit per-container filesystem usage.
    # The application filesystem capacity and free space remain required.
    faltantes = [
        nombre for nombre, valores in muestras.items()
        if not valores and nombre != DISCO_DEL_CONTENEDOR
    ]
    if faltantes:
        raise RuntimeError("Faltan muestras de telemetría: " + ", ".join(faltantes))
    if any(float(muestra["value"][1]) != 1 for muestra in muestras["api"]):
        raise RuntimeError("El endpoint de métricas protegido no está disponible en Prometheus")
    if any(float(muestra["value"][1]) != 1 for muestra in muestras["contenedores"]):
        raise RuntimeError("cAdvisor no está disponible en Prometheus")


def resumen(muestras):
    valores = lambda nombre: [float(muestra["value"][1]) for muestra in muestras[nombre]]
    solicitudes = {}
    for muestra in muestras["solicitudes_http"]:
        estado = muestra.get("metric", {}).get("status", "desconocido")
        solicitudes[estado] = solicitudes.get(estado, 0) + int(float(muestra["value"][1]))
    filesystem_total = max(valores("filesystem_tamano"))
    filesystem_disponible = min(valores("filesystem_disponible"))
    disco_contenedor = valores(DISCO_DEL_CONTENEDOR)
    return {
        "utc": datetime.now(timezone.utc).isoformat(),
        "fuente": "Prometheus del laboratorio Docker; API y cAdvisor",
        "api": {
            "cpu_proceso_usuario_segundos_acumulados": max(valores("proceso_cpu_usuario")),
            "cpu_proceso_sistema_segundos_acumulados": max(valores("proceso_cpu_sistema")),
            "memoria_residente_bytes": max(valores("proceso_memoria_residente")),
            "filesystem_disponible_bytes": filesystem_disponible,
            "filesystem_tamano_bytes": filesystem_total,
            "filesystem_ocupado_porcentaje": round(100 * (filesystem_total - filesystem_disponible) / filesystem_total, 2) if filesystem_total else None,
            "solicitudes_por_estado_http_acumuladas": solicitudes,
        },
        "contenedor_api": {
            "cpu_segundos_acumulados": max(valores("contenedor_cpu")),
            "memoria_working_set_bytes": max(valores("contenedor_memoria")),
            "filesystem_usado_bytes": max(disco_contenedor, default=None),
            "fuente_disco": "cAdvisor" if disco_contenedor else "filesystem de la API en la sección api",
            "red_recibida_bytes_acumulados": sum(valores("contenedor_red_rx")),
            "red_enviada_bytes_acumulados": sum(valores("contenedor_red_tx")),
        },
        "muestras_por_metrica": {nombre: len(datos) for nombre, datos in muestras.items()},
    }


def main():
    limite = time.monotonic() + int(os.getenv("METRICAS_TIMEOUT_SEGUNDOS", "90"))
    ultima = None
    while time.monotonic() < limite:
        try:
            muestra = tomar_muestra()
            asegurar_muestra(muestra)
            resultado = resumen(muestra)
            print(json.dumps(resultado, ensure_ascii=False, indent=2))
            return
        except (OSError, URLError, RuntimeError, ValueError, KeyError) as error:
            ultima = error
            time.sleep(3)
    mensaje = f"No se pudo completar la validación de métricas: {ultima}"
    if os.getenv("GITHUB_ACTIONS") == "true":
        print(f"::error title=Métricas del laboratorio::{mensaje}")
    print(mensaje, file=sys.stderr)
    raise SystemExit(1)


if __name__ == "__main__":
    main()
