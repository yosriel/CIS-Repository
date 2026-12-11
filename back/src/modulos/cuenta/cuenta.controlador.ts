import { Response } from "express";
import { z } from "zod";
import type { SolicitudAutenticada } from "../../intermediarios/requerirAutenticacion";
import * as servicioCuenta from "./cuenta.servicio";
import { obtenerMetaSolicitud } from "../../libreria/metaSolicitud";

export async function manejadorObtenerCuenta(peticion: SolicitudAutenticada, respuesta: Response) {
  const resumen = await servicioCuenta.obtenerResumenCuenta(peticion.user!.id);
  respuesta.json(resumen);
}

const esquemaBloqueoTarjeta = z.strictObject({ blocked: z.boolean(), otpCode: z.string().regex(/^\d{6}$/) });

export async function manejadorBloqueoTarjeta(peticion: SolicitudAutenticada, respuesta: Response) {
  const { blocked, otpCode } = esquemaBloqueoTarjeta.parse(peticion.body);
  const tarjetaBloqueada = await servicioCuenta.establecerBloqueoTarjeta(peticion.user!.id, blocked, otpCode, obtenerMetaSolicitud(peticion));
  respuesta.json({ cardBlocked: tarjetaBloqueada });
}

const esquemaReporteTarjeta = z.strictObject({ reason: z.enum(["theft", "loss"]) });

export async function manejadorReporteTarjeta(peticion: SolicitudAutenticada, respuesta: Response) {
  const { reason } = esquemaReporteTarjeta.parse(peticion.body);
  respuesta.json(await servicioCuenta.reportarTarjeta(peticion.user!.id, reason));
}

export async function manejadorDeudaDemo(peticion: SolicitudAutenticada, respuesta: Response) {
  respuesta.json(await servicioCuenta.cargarDeudaDemo(peticion.user!.id));
}

const esquemaPagoTarjeta = z.object({ amount: z.number().positive().multipleOf(0.01) });

export async function manejadorPagoTarjeta(peticion: SolicitudAutenticada, respuesta: Response) {
  const { amount } = esquemaPagoTarjeta.parse(peticion.body);
  const resumen = await servicioCuenta.pagarTarjeta(peticion.user!.id, amount, obtenerMetaSolicitud(peticion));
  respuesta.json(resumen);
}

const esquemaRevelarCvv = z.object({ otpCode: z.string().regex(/^\d{6}$/, "El código debe tener 6 dígitos") });

export async function manejadorRevelarCvv(peticion: SolicitudAutenticada, respuesta: Response) {
  const { otpCode } = esquemaRevelarCvv.parse(peticion.body);
  const resultado = await servicioCuenta.revelarCvv(peticion.user!.id, otpCode, obtenerMetaSolicitud(peticion));
  respuesta.json(resultado);
}
