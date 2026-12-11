import { timingSafeEqual } from "crypto";
import { statfsSync } from "fs";
import { RequestHandler, Router } from "express";
import { env } from "../../configuracion/entorno";

const intervalosSegundos = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];
const conteos = new Map<string, number>();
const duraciones = new Map<string, { conteo: number; suma: number; intervalos: number[] }>();

function etiqueta(valor: string): string {
  return valor.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n");
}

function rutaPrometheus(ruta: unknown): string {
  if (typeof ruta !== "string") return "unmatched";
  return ruta.startsWith("/") ? ruta : `/${ruta}`;
}

export const registrarMetricasHttp: RequestHandler = (solicitud, respuesta, siguiente) => {
  const inicio = process.hrtime.bigint();
  respuesta.once("finish", () => {
    const metodo = /^[A-Z]+$/.test(solicitud.method) ? solicitud.method : "OTHER";
    const rutaExpress = solicitud.route?.path;
    const ruta = rutaExpress === undefined
      ? "unmatched"
      : rutaPrometheus(`${solicitud.baseUrl}${rutaExpress}`);
    const estado = String(respuesta.statusCode);
    const clave = `${metodo}\u0000${ruta}\u0000${estado}`;
    conteos.set(clave, (conteos.get(clave) ?? 0) + 1);

    const duracion = Number(process.hrtime.bigint() - inicio) / 1_000_000_000;
    const actual = duraciones.get(clave) ?? { conteo: 0, suma: 0, intervalos: intervalosSegundos.map(() => 0) };
    actual.conteo += 1;
    actual.suma += duracion;
    intervalosSegundos.forEach((limite, indice) => {
      if (duracion <= limite) actual.intervalos[indice] += 1;
    });
    duraciones.set(clave, actual);
  });
  siguiente();
};

function autenticar(tokenEsperado: string | undefined, autorizacion: string | undefined): boolean {
  if (!tokenEsperado || !autorizacion) return false;
  const coincidencia = /^Bearer ([A-Za-z0-9._~-]{32,})$/.exec(autorizacion);
  if (!coincidencia) return false;
  const esperado = Buffer.from(tokenEsperado);
  const recibido = Buffer.from(coincidencia[1]);
  return esperado.length === recibido.length && timingSafeEqual(esperado, recibido);
}

function contador(nombre: string, ayuda: string, valor: number): string[] {
  return [`# HELP ${nombre} ${ayuda}`, `# TYPE ${nombre} counter`, `${nombre} ${valor}`];
}

export function exportarMetricas(): string {
  const cpu = process.cpuUsage();
  const salida = [
    ...contador("process_cpu_user_seconds_total", "CPU seconds consumed in user mode by this process.", cpu.user / 1_000_000),
    ...contador("process_cpu_system_seconds_total", "CPU seconds consumed in system mode by this process.", cpu.system / 1_000_000),
    "# HELP process_resident_memory_bytes Resident memory used by this process in bytes.",
    "# TYPE process_resident_memory_bytes gauge",
    `process_resident_memory_bytes ${process.memoryUsage().rss}`,
    "# HELP process_heap_used_bytes Heap used by this process in bytes.",
    "# TYPE process_heap_used_bytes gauge",
    `process_heap_used_bytes ${process.memoryUsage().heapUsed}`,
    "# HELP process_heap_total_bytes Total V8 heap allocated by this process in bytes.",
    "# TYPE process_heap_total_bytes gauge",
    `process_heap_total_bytes ${process.memoryUsage().heapTotal}`,
  ];

  try {
    const fs = statfsSync(process.cwd());
    salida.push(
      "# HELP process_filesystem_size_bytes Capacity of the filesystem containing the application working directory.",
      "# TYPE process_filesystem_size_bytes gauge",
      `process_filesystem_size_bytes ${fs.blocks * fs.bsize}`,
      "# HELP process_filesystem_available_bytes Available filesystem space for the application working directory.",
      "# TYPE process_filesystem_available_bytes gauge",
      `process_filesystem_available_bytes ${fs.bavail * fs.bsize}`,
      "# HELP process_filesystem_metrics_available Whether filesystem metrics could be read (1=yes, 0=no).",
      "# TYPE process_filesystem_metrics_available gauge",
      "process_filesystem_metrics_available 1"
    );
  } catch {
    salida.push(
      "# HELP process_filesystem_metrics_available Whether filesystem metrics could be read (1=yes, 0=no).",
      "# TYPE process_filesystem_metrics_available gauge",
      "process_filesystem_metrics_available 0"
    );
  }

  salida.push(
    "# HELP http_requests_total Completed HTTP requests grouped by route template, method and status.",
    "# TYPE http_requests_total counter"
  );
  for (const [clave, valor] of conteos) {
    const [metodo, ruta, estado] = clave.split("\u0000");
    salida.push(`http_requests_total{method="${etiqueta(metodo)}",route="${etiqueta(ruta)}",status="${etiqueta(estado)}"} ${valor}`);
  }

  salida.push(
    "# HELP http_request_duration_seconds Request duration in seconds grouped by route template, method and status.",
    "# TYPE http_request_duration_seconds histogram"
  );
  for (const [clave, valor] of duraciones) {
    const [metodo, ruta, estado] = clave.split("\u0000");
    const etiquetas = `method="${etiqueta(metodo)}",route="${etiqueta(ruta)}",status="${etiqueta(estado)}"`;
    intervalosSegundos.forEach((limite, indice) => {
      salida.push(`http_request_duration_seconds_bucket{${etiquetas},le="${limite}"} ${valor.intervalos[indice]}`);
    });
    salida.push(`http_request_duration_seconds_bucket{${etiquetas},le="+Inf"} ${valor.conteo}`);
    salida.push(`http_request_duration_seconds_sum{${etiquetas}} ${valor.suma}`);
    salida.push(`http_request_duration_seconds_count{${etiquetas}} ${valor.conteo}`);
  }

  return `${salida.join("\n")}\n`;
}

export function crearMetricsRouter(token: string | undefined = env.MONITORING_TOKEN): Router {
  const router = Router();
  router.get("/internal/metrics", (solicitud, respuesta) => {
    if (!autenticar(token, solicitud.get("authorization"))) {
      respuesta.status(404).end();
      return;
    }
    respuesta.set({
      "Cache-Control": "no-store",
      "Content-Type": "text/plain; version=0.0.4; charset=utf-8",
    }).send(exportarMetricas());
  });
  return router;
}

export const metricsRouter = crearMetricsRouter();
