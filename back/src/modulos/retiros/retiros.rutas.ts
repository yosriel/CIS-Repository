import { Router } from "express";
import { z } from "zod";
import { requerirAutenticacion, type SolicitudAutenticada } from "../../intermediarios/requerirAutenticacion";
import { asyncHandler } from "../../libreria/manejadorAsincrono";
import { obtenerMetaSolicitud } from "../../libreria/metaSolicitud";
import { passwordResetLimiter, transferLimiter } from "../../intermediarios/limiteTasa";
import * as servicio from "./retiros.servicio";

export const withdrawalsRouter = Router();
withdrawalsRouter.use(requerirAutenticacion);

const monto = z.object({ amount: z.number().positive().max(10000).multipleOf(0.01) }).strict();
const retiro = monto.extend({ otpCode: z.string().regex(/^\d{6}$/, "El código debe tener 6 dígitos") });

withdrawalsRouter.post("/otp/request", passwordResetLimiter, asyncHandler(async (req: SolicitudAutenticada, res) => {
  const { amount } = monto.parse(req.body);
  await servicio.solicitarRetiro(req.user!.id, amount, obtenerMetaSolicitud(req));
  res.status(204).end();
}));

withdrawalsRouter.post("/", transferLimiter, asyncHandler(async (req: SolicitudAutenticada, res) => {
  const { amount, otpCode } = retiro.parse(req.body);
  res.status(201).json(await servicio.crearRetiro(req.user!.id, amount, otpCode, obtenerMetaSolicitud(req)));
}));

withdrawalsRouter.post("/:id/cancel", asyncHandler(async (req: SolicitudAutenticada, res) => {
  await servicio.cancelarRetiro(req.user!.id, req.params.id);
  res.status(204).end();
}));

withdrawalsRouter.post("/:id/renew", asyncHandler(async (req: SolicitudAutenticada, res) => {
  res.json(await servicio.renovarRetiro(req.user!.id, req.params.id, obtenerMetaSolicitud(req)));
}));
