import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "../configuracion/entorno";
import { ErrorHttp } from "../intermediarios/manejadorErrores";
import { cifrar, descifrar } from "./criptografia";
import { normalizarImagenFacial } from "./imagenFacial";

const prefijo = "cis-local:";

export async function guardarReferenciaLocal(imagen: string): Promise<string> {
  if (!env.isLab) throw new ErrorHttp(503, "Almacenamiento local deshabilitado");
  const id = randomUUID();
  const cifrada = cifrar(await normalizarImagenFacial(imagen));
  await mkdir(env.LAB_FACE_DIR, { mode: 0o700, recursive: true });
  await writeFile(join(env.LAB_FACE_DIR, id), cifrada, { mode: 0o600, flag: "wx" });
  return prefijo + id;
}

export async function leerReferenciaLocal(referencia: string): Promise<string> {
  const id = referencia.slice(prefijo.length);
  if (!env.isLab || !referencia.startsWith(prefijo) ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)) {
    throw new ErrorHttp(503, "La referencia facial local no está disponible");
  }
  try {
    return descifrar(await readFile(join(env.LAB_FACE_DIR, id), "utf8"));
  } catch {
    throw new ErrorHttp(503, "La referencia facial local no está disponible");
  }
}
