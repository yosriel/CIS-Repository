import { v2 as cloudinary } from "cloudinary";
import { env } from "../configuracion/entorno";
import { ErrorHttp } from "../intermediarios/manejadorErrores";
import { normalizarImagenFacial } from "./imagenFacial";

const PREFIJO_REFERENCIA = "cloudinary-auth:";
const MAX_BYTES_REFERENCIA = 3_932_160;

if (env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

export async function subirReferenciaFacial(base64: string, idPublico: string): Promise<string> {
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    throw new ErrorHttp(503, "El almacenamiento de fotos no está configurado");
  }

  const imagen = await normalizarImagenFacial(base64);
  const resultado = await cloudinary.uploader.upload(`data:image/jpeg;base64,${imagen}`, {
    folder: "novabank/face-references",
    public_id: idPublico,
    overwrite: true,
    resource_type: "image",
    type: "authenticated",
    format: "jpg",
  });

  return PREFIJO_REFERENCIA + resultado.public_id;
}

export function urlTemporalReferenciaFacial(referencia: string): string {
  if (!referencia.startsWith(PREFIJO_REFERENCIA)) return referencia;
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    throw new ErrorHttp(503, "El almacenamiento de fotos no está configurado");
  }
  return cloudinary.utils.private_download_url(referencia.slice(PREFIJO_REFERENCIA.length), "jpg", {
    type: "authenticated",
    resource_type: "image",
    expires_at: Math.floor(Date.now() / 1000) + 120,
  });
}

export async function descargarReferenciaFacial(referencia: string): Promise<string> {
  const url = URL.parse(urlTemporalReferenciaFacial(referencia));
  if (!url || !["https://api.cloudinary.com", "https://res.cloudinary.com"].includes(url.origin)) {
    throw new ErrorHttp(503, "La referencia facial no está disponible");
  }

  const respuesta = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(6000) }).catch(() => null);
  if (!respuesta?.ok || !respuesta.body) {
    throw new ErrorHttp(503, "La referencia facial no está disponible");
  }
  const lector = respuesta.body.getReader();
  const partes: Buffer[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await lector.read();
      if (done) return Buffer.concat(partes, bytes).toString("base64");
      bytes += value.byteLength;
      if (bytes > MAX_BYTES_REFERENCIA) {
        await lector.cancel();
        throw new Error("Referencia demasiado grande");
      }
      partes.push(Buffer.from(value));
    }
  } catch {
    throw new ErrorHttp(503, "No se pudo leer la referencia facial");
  } finally {
    lector.releaseLock();
  }
}
