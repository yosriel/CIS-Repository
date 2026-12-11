import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { asyncHandler } from "../../libreria/manejadorAsincrono";
import { consultarDni } from "./dni.servicio";
import { env } from "../../configuracion/entorno";

// El laboratorio publica únicamente su catálogo de documentos ficticios.
const limitadorDni = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Demasiadas consultas de DNI. Intenta de nuevo en unos minutos." },
});

const esquemaParametroDni = z.object({ dni: z.string().regex(/^\d{8}$/, "El DNI debe tener 8 dígitos") });

export const dniRouter = Router();

dniRouter.get(
  "/:dni",
  (_peticion, _respuesta, siguiente) => siguiente(env.isLab ? undefined : "route"),
  limitadorDni,
  asyncHandler(async (peticion, respuesta) => {
    const { dni } = esquemaParametroDni.parse(peticion.params);
    const resultado = await consultarDni(dni);
    respuesta.json(resultado);
  })
);
