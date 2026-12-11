"""Regenera los gráficos SVG con Matplotlib 3.11."""
import json
from datetime import datetime, timezone
from pathlib import Path

import matplotlib.pyplot as plt
from matplotlib.dates import DateFormatter
from matplotlib.ticker import FixedLocator

CARPETA = Path(__file__).resolve().parent
plt.rcParams.update({"svg.fonttype": "none", "font.family": "DejaVu Sans"})


def cargar(nombre):
    return json.loads((CARPETA / nombre).read_text())


def guardar(figura, nombre):
    destino = CARPETA / nombre
    figura.savefig(destino)
    plt.close(figura)
    destino.write_text("\n".join(linea.rstrip() for linea in destino.read_text().splitlines()) + "\n")


carga = cargar("carga-caliente.json")["stages"] + [cargar("carga-estres.json")]
concurrencia = [etapa["concurrency"] for etapa in carga]
fig, (latencia, caudal) = plt.subplots(2, 1, figsize=(9, 6), sharex=True, layout="constrained")
for campo, nombre, color in [
    ("p50_ms", "Mediana", "#176b99"), ("p95_ms", "p95", "#bf5238"), ("p99_ms", "p99", "#65508a"),
]:
    latencia.plot(concurrencia, [etapa[campo] for etapa in carga], "o-", label=nombre, color=color)
latencia.axhline(1000, color="#475569", linestyle="--", linewidth=1, label="Objetivo interno de p95")
latencia.set_ylabel("Latencia HTTPS (ms)")
latencia.legend(frameon=False, ncol=2)
caudal.plot(concurrencia, [etapa["rps"] for etapa in carga], "o-", color="#176b99")
caudal.xaxis.set_major_locator(FixedLocator(concurrencia))
caudal.set(xlabel="Clientes concurrentes", ylabel="Respuestas por segundo", ylim=(0, None))
for eje in (latencia, caudal):
    eje.grid(alpha=0.2)
    eje.spines[["right", "top"]].set_visible(False)
fig.suptitle("NovaBank · Carga y estrés de GET /health/db", fontweight="bold")
guardar(fig, "rendimiento.svg")

recursos = cargar("render-metricas.json")
fig, ejes = plt.subplots(2, 2, figsize=(10.5, 6), layout="constrained")
for eje, clave, titulo, unidad, divisor, limite in [
    (ejes[0, 0], "api_cpu", "CPU de la API en Render", "Núcleos", 1, 0.15),
    (ejes[0, 1], "api_memory", "Memoria de la API en Render", "MiB", 2**20, 512),
    (ejes[1, 0], "api_network", "Tráfico saliente en Render", "MB por intervalo", 1, None),
]:
    for serie in recursos["metrics"][clave]["series"]:
        puntos = serie["points"]
        eje.scatter([datetime.fromisoformat(p["timestamp"]) for p in puntos],
                    [p["value"] / divisor for p in puntos], color="#176b99", s=18)
    if limite is not None:
        eje.axhline(limite, color="#bf5238", linestyle="--", linewidth=1, label="Límite del plan")
        eje.legend(loc="lower left", frameon=False, fontsize=8)
    eje.set(title=titulo, ylabel=unidad, xlabel="Hora UTC", ylim=(0, None))
    eje.xaxis.set_major_formatter(DateFormatter("%H:%M", tz=timezone.utc))
    eje.grid(alpha=0.2)
    eje.spines[["right", "top"]].set_visible(False)
disco = ejes[1, 1]
mib = recursos["database"]["bytes_logicos"] / 2**20
disco.bar(["Base actual"], [mib], color="#176b99", width=0.45)
disco.text(0, mib + 0.25, f"{mib:.2f} MiB", ha="center")
disco.set(title="Tamaño lógico en Neon", ylabel="MiB", ylim=(0, mib * 1.2))
disco.spines[["right", "top"]].set_visible(False)
fig.suptitle("NovaBank · Monitoreo del despliegue gratuito", fontweight="bold")
guardar(fig, "monitoreo.svg")
