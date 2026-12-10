#!/usr/bin/env python3
"""Carga ligera escalonada para endpoint de health check. Uso: API_URL=... python3 medir_carga.py"""
import concurrent.futures
import json
import os
import statistics
import time
import urllib.request
from pathlib import Path

URL = os.getenv("API_URL", "https://novabank-cis-api-zilo.onrender.com/health/db")
REQUESTS_PER_STEP = 30


def request(_):
    started = time.perf_counter()
    try:
        req = urllib.request.Request(URL, headers={"User-Agent": "CIS-Performance-Evaluation/1.0"})
        with urllib.request.urlopen(req, timeout=30) as response:
            response.read()
            return (time.perf_counter() - started) * 1000, response.status
    except Exception as error:  # Se registra la clase, nunca credenciales/cuerpo sensible.
        return (time.perf_counter() - started) * 1000, type(error).__name__


def main():
    results = []
    for concurrency in (1, 5, 10):
        started = time.perf_counter()
        with concurrent.futures.ThreadPoolExecutor(max_workers=concurrency) as pool:
            samples = list(pool.map(request, range(REQUESTS_PER_STEP)))
        elapsed = time.perf_counter() - started
        latencies = sorted(item[0] for item in samples)
        results.append({
            "concurrency": concurrency,
            "requests": len(samples),
            "success": sum(item[1] == 200 for item in samples),
            "errors": sum(item[1] != 200 for item in samples),
            "p50_ms": round(statistics.median(latencies), 1),
            "p95_ms": round(latencies[min(len(latencies) - 1, int(len(latencies) * .95))], 1),
            "max_ms": round(max(latencies), 1),
            "rps": round(len(samples) / elapsed, 2),
        })
    output = Path(__file__).with_name("carga-render.json")
    output.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
