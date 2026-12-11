"""Genera cuatro gráficos de métricas observadas. Requiere matplotlib."""
import json
from datetime import datetime, timezone
from pathlib import Path

import matplotlib.pyplot as plt
from matplotlib.dates import DateFormatter

folder = Path(__file__).resolve().parent
data = json.loads((folder / "render-metricas.json").read_text())
panels = [
    ("api_cpu", "CPU de la API", "Núcleos", 1, 0.15),
    ("api_memory", "Memoria de la API", "MiB", 2**20, 512),
    ("db_disk", "Disco de PostgreSQL", "MiB", 2**20, 1020702700 / 2**20),
    ("api_egress", "Tráfico saliente", "MB según Render", 1, None),
]
plt.rcParams.update({"font.family": "DejaVu Sans", "svg.fonttype": "none"})
fig, axes = plt.subplots(2, 2, figsize=(11, 6.2), layout="constrained")
for ax, (key, title, unit, divisor, limit) in zip(axes.flat, panels):
    for series in data["metrics"][key]["series"]:
        points = series["points"]
        ax.scatter(
            [datetime.fromisoformat(point["timestamp"]) for point in points],
            [point["value"] / divisor for point in points],
            color="#176b99", s=13, alpha=0.8,
        )
    ax.set(xlabel="Hora UTC", ylabel=unit)
    ax.set_title(title, loc="left", fontweight="bold")
    if limit is not None:
        ax.axhline(limit, color="#9b4b23", linestyle="--", linewidth=1.2, label="Límite del plan")
        ax.legend(loc="upper right", frameon=False, fontsize=8)
    ax.grid(axis="y", alpha=0.22)
    ax.set_ylim(bottom=0)
    ax.xaxis.set_major_formatter(DateFormatter("%H:%M", tz=timezone.utc))
    ax.spines[["top", "right"]].set_visible(False)
fig.suptitle("NovaBank · Recursos observados en Render", fontsize=16, fontweight="bold")
output = folder / "render-metricas.svg"
fig.savefig(output)
output.write_text("\n".join(line.rstrip() for line in output.read_text().splitlines()) + "\n")
