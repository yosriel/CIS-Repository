import { env } from "../../configuracion/entorno";
import { ErrorHttp } from "../../intermediarios/manejadorErrores";

export type DniLookupResult = {
  dni: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  fullName: string;
};

// Consulta respaldada por RENIEC a través de Decolecta (https://decolecta.com).
// Los nombres de los campos están fijados a lo que su API realmente
// devuelve — verificado a mano contra una respuesta real, no adivinado de
// la documentación, ya que la forma de las APIs de terceros cambia.
export async function consultarDni(dni: string): Promise<DniLookupResult> {
  if (env.isLab) {
    const nombres = dni === "00000001" ? "Alex" : dni === "00000002" ? "Sam" : undefined;
    if (!nombres) throw new ErrorHttp(404, "No se encontró un documento en el catálogo de pruebas");
    return {
      dni, nombres, apellidoPaterno: "Demo", apellidoMaterno: "CIS",
      fullName: `${nombres} Demo CIS`,
    };
  }

  if (!env.DNI_PROVIDER_TOKEN) {
    throw new ErrorHttp(503, "El servicio de verificación de identidad no está configurado");
  }

  const url = new URL("https://api.decolecta.com/v1/reniec/dni");
  url.searchParams.set("numero", dni);
  const respuesta = await fetch(url, {
    headers: { Authorization: `Bearer ${env.DNI_PROVIDER_TOKEN}` },
    signal: AbortSignal.timeout(8_000),
    redirect: "error",
  }).catch(() => {
    throw new ErrorHttp(503, "La verificación del DNI no está disponible. Intenta de nuevo.");
  });

  if (respuesta.status === 404) {
    throw new ErrorHttp(404, "No se encontró información para ese DNI");
  }
  if (respuesta.status === 429) {
    throw new ErrorHttp(429, "Se alcanzó el límite de consultas del proveedor, intenta más tarde");
  }
  if (!respuesta.ok) {
    throw new ErrorHttp(502, "El servicio de verificación de identidad no está disponible");
  }

  const datos = (await respuesta.json()) as Record<string, unknown>;

  const nombres = String(datos.first_name ?? "");
  const apellidoPaterno = String(datos.first_last_name ?? "");
  const apellidoMaterno = String(datos.second_last_name ?? "");
  const nombreCompleto = String(datos.full_name ?? [nombres, apellidoPaterno, apellidoMaterno].filter(Boolean).join(" "));

  if ((!nombres && !nombreCompleto) || (datos.document_number != null && String(datos.document_number) !== dni)) {
    throw new ErrorHttp(502, "Respuesta inesperada del servicio de verificación de identidad");
  }

  return { dni, nombres, apellidoPaterno, apellidoMaterno, fullName: nombreCompleto };
}

function normalizarNombre(nombre: string): string {
  return nombre.normalize("NFKD").replace(/\p{M}/gu, "").toUpperCase().trim().replace(/\s+/g, " ");
}

export async function verificarDniRegistro(dni: string, nombre: string): Promise<void> {
  const discrepancia = new ErrorHttp(422, "El DNI y el nombre no coinciden. Revisa los datos de tu documento.");
  const datos = await consultarDni(dni).catch((error: unknown) => {
    if (error instanceof ErrorHttp && error.status === 404) throw discrepancia;
    throw error;
  });
  const nombres = normalizarNombre(datos.nombres);
  const apellidos = normalizarNombre(`${datos.apellidoPaterno} ${datos.apellidoMaterno}`);
  const coincidentes = nombres && apellidos
    ? [`${nombres} ${apellidos}`, `${apellidos} ${nombres}`]
    : [normalizarNombre(datos.fullName)];
  if (!coincidentes.includes(normalizarNombre(nombre))) throw discrepancia;
}
