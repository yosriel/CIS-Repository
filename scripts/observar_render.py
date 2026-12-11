#!/usr/bin/env python3
"""Consulta métricas nativas del servicio NovaBank en Render, sin guardar credenciales."""
import json
import math
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

API_KEY = os.getenv("RENDER_API_KEY", "")
SERVICE_ID = os.getenv("RENDER_SERVICE_ID", "")
API_BASE = "https://api.render.com/v1/metrics"
ID_VALIDO = re.compile(r"^srv-[A-Za-z0-9_-]{4,120}$")


def consultar(endpoint, inicio, fin):
    parametros = {
        "resource": SERVICE_ID,
        "startTime": inicio.isoformat(timespec="seconds").replace("+00:00", "Z"),
        "endTime": fin.isoformat(timespec="seconds").replace("+00:00", "Z"),
    }
    if endpoint != "bandwidth":
        parametros["resolutionSeconds"] = "60"
    solicitud = Request(
        f"{API_BASE}/{endpoint}?{urlencode(parametros)}",
        headers={"Authorization": f"Bearer {API_KEY}", "Accept": "application/json"},
    )
    with urlopen(solicitud, timeout=20) as respuesta:
        if respuesta.status != 200:
            raise RuntimeError(f"Render respondió con estado HTTP {respuesta.status}")
        cuerpo = json.load(respuesta)
    if isinstance(cuerpo, dict):
        cuerpo = cuerpo.get("data", [])
    if not isinstance(cuerpo, list):
        raise RuntimeError("Render devolvió un formato de métricas inesperado")
    return cuerpo


def muestras(series):
    if isinstance(series, dict):
        series = series.get("series", series.get("data", []))
    resultado = []
    for serie in series:
        if not isinstance(serie, dict):
            continue
        etiquetas = serie.get("labels", [])
        if isinstance(etiquetas, list):
            etiquetas = {etiqueta.get("field"): etiqueta.get("value") for etiqueta in etiquetas
                         if isinstance(etiqueta, dict)}
        elif not isinstance(etiquetas, dict):
            etiquetas = {}
        for punto in serie.get("values", serie.get("points", [])):
            try:
                valor = float(punto["value"])
            except (KeyError, TypeError, ValueError):
                continue
            if math.isfinite(valor):
                resultado.append({
                    "etiquetas": etiquetas,
                    "valor": valor,
                    "unidad": punto.get("unit", serie.get("unit", "sin unidad")),
                    "utc": punto.get("timestamp"),
                })
    return resultado


def maxima_muestra(datos):
    if not datos:
        return None
    return max(datos, key=lambda muestra: muestra["valor"])


def ejecutar():
    if not API_KEY or not ID_VALIDO.fullmatch(SERVICE_ID):
        raise RuntimeError("Configura RENDER_API_KEY y RENDER_SERVICE_ID (srv-...) en Actions")
    fin = datetime.now(timezone.utc)
    inicio = fin - timedelta(hours=1)
    datos = {
        "cpu": muestras(consultar("cpu", inicio, fin)),
        "limite_cpu": muestras(consultar("cpu-limit", inicio, fin)),
        "memoria": muestras(consultar("memory", inicio, fin)),
        "limite_memoria": muestras(consultar("memory-limit", inicio, fin)),
        "disco_persistente": muestras(consultar("disk-usage", inicio, fin)),
        "red_salida": muestras(consultar("bandwidth", inicio, fin)),
        "solicitudes_http": muestras(consultar("http-requests", inicio, fin)),
    }
    cpu = maxima_muestra(datos["cpu"])
    limite_cpu = maxima_muestra(datos["limite_cpu"])
    memoria = maxima_muestra(datos["memoria"])
    limite = maxima_muestra(datos["limite_memoria"])
    alerta_memoria = None
    if memoria and limite and limite["valor"] > 0 and memoria["unidad"] == limite["unidad"]:
        porcentaje = memoria["valor"] / limite["valor"] * 100
        alerta_memoria = porcentaje >= 90
    else:
        porcentaje = None
    cpu_porcentaje = None
    if cpu and limite_cpu and limite_cpu["valor"] > 0 and cpu["unidad"] == limite_cpu["unidad"]:
        cpu_porcentaje = cpu["valor"] / limite_cpu["valor"] * 100
    solicitudes = {}
    for muestra in datos["solicitudes_http"]:
        estado = str(muestra["etiquetas"].get("statusCode", muestra["etiquetas"].get("status_code", "desconocido")))
        solicitudes[estado] = solicitudes.get(estado, 0) + muestra["valor"]
    trafico = {}
    for muestra in datos["red_salida"]:
        etiqueta = str(muestra["etiquetas"].get("trafficSource", muestra["etiquetas"].get("traffic_source", "salida total")))
        trafico[etiqueta] = max(trafico.get(etiqueta, float("-inf")), muestra["valor"])
    return {
        "utc": fin.isoformat(),
        "ventana": "última hora (métricas nativas de Render)",
        "servicio": SERVICE_ID,
        "cpu_maximo": {"valor": cpu["valor"], "unidad": cpu["unidad"], "utc": cpu["utc"]} if cpu else None,
        "limite_cpu": {"valor": limite_cpu["valor"], "unidad": limite_cpu["unidad"]} if limite_cpu else None,
        "cpu_porcentaje_del_limite": round(cpu_porcentaje, 2) if cpu_porcentaje is not None else None,
        "memoria_maxima": {"valor": memoria["valor"], "unidad": memoria["unidad"], "utc": memoria["utc"]} if memoria else None,
        "limite_memoria": {"valor": limite["valor"], "unidad": limite["unidad"]} if limite else None,
        "memoria_porcentaje_del_limite": round(porcentaje, 2) if porcentaje is not None else None,
        "disco_persistente_maximo": ({"valor": maxima_muestra(datos["disco_persistente"])["valor"],
                                       "unidad": maxima_muestra(datos["disco_persistente"])["unidad"]}
                                      if datos["disco_persistente"] else None),
        "trafico_saliente_maximo_por_serie": trafico,
        "solicitudes_http_acumuladas_por_estado": solicitudes,
        "series": {nombre: len(valores) for nombre, valores in datos.items()},
        "alertas": (["Uso de memoria alcanzó al menos el 90 % del límite del servicio"] if alerta_memoria else [])
                   + (["Uso de CPU alcanzó al menos el 90 % del límite del servicio"]
                      if cpu_porcentaje is not None and cpu_porcentaje >= 90 else []),
        "nota": "Render entrega ancho de banda saliente; CPU/memoria de proceso y disco de ejecución se recogen también en /internal/metrics.",
    }


def main():
    try:
        resultado = ejecutar()
    except (HTTPError, URLError, TimeoutError, RuntimeError, ValueError, KeyError) as error:
        # No imprimir URL, cabeceras ni cuerpos del proveedor para evitar filtrar el token.
        detalle = f"HTTP {error.code}" if isinstance(error, HTTPError) else type(error).__name__
        print(f"No se pudieron recoger métricas de Render ({detalle}). Revisa la configuración de lectura.", file=sys.stderr)
        raise SystemExit(1)
    print(json.dumps(resultado, ensure_ascii=False, indent=2))
    lineas = [
        "### Métricas nativas del servicio en Render (última hora)", "",
        "| Recurso | Máximo o acumulado |", "|---|---:|",
        (f"| CPU del servicio | {resultado['cpu_maximo']['valor']} {resultado['cpu_maximo']['unidad']}"
         + (f" ({resultado['cpu_porcentaje_del_limite']} % del límite)" if resultado["cpu_porcentaje_del_limite"] is not None else "") + " |"
         if resultado["cpu_maximo"] else "| CPU del servicio | Sin series devueltas |"),
        (f"| Memoria | {resultado['memoria_maxima']['valor']} {resultado['memoria_maxima']['unidad']}"
         + (f" ({resultado['memoria_porcentaje_del_limite']} % del límite)" if resultado["memoria_porcentaje_del_limite"] is not None else "") + " |"
         if resultado["memoria_maxima"] else "| Memoria | Sin series devueltas |"),
        (f"| Disco persistente | {resultado['disco_persistente_maximo']['valor']} {resultado['disco_persistente_maximo']['unidad']} |"
         if resultado["disco_persistente_maximo"] else "| Disco persistente | No hay disco persistente o la API no devolvió series |"),
        f"| Red saliente por categoría | `{json.dumps(resultado['trafico_saliente_maximo_por_serie'], ensure_ascii=False, sort_keys=True)}` |",
        f"| Solicitudes HTTP por estado | `{json.dumps(resultado['solicitudes_http_acumuladas_por_estado'], ensure_ascii=False, sort_keys=True)}` |",
        f"| Resultado | {'ALERTA: ' + '; '.join(resultado['alertas']) if resultado['alertas'] else 'Sin alerta de memoria'} |",
        "", "La serie de red corresponde a tráfico saliente; el laboratorio cAdvisor registra RX y TX de contenedores.", "",
    ]
    resumen = os.getenv("GITHUB_STEP_SUMMARY")
    if resumen:
        with open(resumen, "a", encoding="utf-8") as archivo:
            archivo.write("\n".join(lineas))
    if resultado["alertas"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
