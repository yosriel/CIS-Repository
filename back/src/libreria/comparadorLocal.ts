import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { setTimeout as esperar } from "node:timers/promises";

export const URL_COMPARADOR_LOCAL = "http://127.0.0.1:8080";

export async function iniciarComparadorLocal(): Promise<void> {
  const directorio = resolve(__dirname, "../../rostro");
  const proceso = spawn("python3", ["-u", "servidor.py"], {
    cwd: directorio,
    env: {
      PATH: process.env.PATH,
      PYTHONPATH: resolve(directorio, ".deps"),
      PYTHONDONTWRITEBYTECODE: "1",
      OPENBLAS_NUM_THREADS: "1",
      MALLOC_ARENA_MAX: "2",
      OPENCV_IO_MAX_IMAGE_PIXELS: "1048576",
    },
    stdio: ["ignore", "ignore", "inherit"],
  });

  let listo = false;
  const fallo = new Promise<never>((_, rechazar) => {
    const informar = () => {
      const error = new Error("Se detuvo el comparador facial local");
      if (listo) {
        console.error(error.message);
        process.exit(1);
      }
      rechazar(error);
    };
    proceso.once("error", informar);
    proceso.once("exit", informar);
  });
  process.once("exit", () => proceso.kill());
  for (const senal of ["SIGINT", "SIGTERM"] as const) {
    process.once(senal, () => {
      proceso.kill();
      process.exit(0);
    });
  }

  const comprobarInicio = async () => {
    const limite = Date.now() + 20_000;
    while (Date.now() < limite) {
      const estado = await fetch(new URL("/health", URL_COMPARADOR_LOCAL), {
        signal: AbortSignal.timeout(1000),
      }).catch(() => null);
      if (estado?.ok) return;
      await esperar(250);
    }
    throw new Error("El comparador facial local no inició a tiempo");
  };
  await Promise.race([fallo, comprobarInicio()]);
  listo = true;
  console.log("Comparador facial local disponible");
}
