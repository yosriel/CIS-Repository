import { env } from "../../configuracion/entorno";
import { ErrorHttp } from "../../intermediarios/manejadorErrores";
import { URL_COMPARADOR_LOCAL } from "../../libreria/comparadorLocal";
import { normalizarImagenFacial } from "../../libreria/imagenFacial";

export type FaceCompareResult = { matched: boolean; confidence: number; threshold: number };
type EntradaImagen = { base64: string };

let comparacionesActivas = 0;

export async function compareFaces(imagen1: EntradaImagen, imagen2: EntradaImagen): Promise<FaceCompareResult> {
  if (!env.isLab && env.OPENCV_LOCAL !== "1") {
    throw new ErrorHttp(503, "El servicio de verificación facial no está configurado");
  }
  if (comparacionesActivas >= 2) {
    throw new ErrorHttp(429, "El comparador facial está ocupado. Intenta en unos segundos.");
  }

  comparacionesActivas++;
  try {
    const first = await normalizarImagenFacial(imagen1.base64);
    const second = await normalizarImagenFacial(imagen2.base64);
    const url = env.isLab ? env.LAB_FACE_URL : URL_COMPARADOR_LOCAL;
    const respuesta = await fetch(new URL("/compare", url), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ first, second }),
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    if (respuesta?.status === 422) throw new ErrorHttp(422, "Se requiere un rostro claro por imagen");
    if (!respuesta?.ok) throw new ErrorHttp(503, "El comparador facial no está disponible");

    const dato = await respuesta.json().catch(() => null) as FaceCompareResult | null;
    if (!dato || typeof dato.matched !== "boolean" ||
      !Number.isFinite(dato.confidence) || !Number.isFinite(dato.threshold)) {
      throw new ErrorHttp(502, "Respuesta inválida del comparador facial");
    }
    return dato;
  } finally {
    comparacionesActivas--;
  }
}
