import { Router } from "express";
import { requerirAutenticacion } from "../../intermediarios/requerirAutenticacion";
import { asyncHandler } from "../../libreria/manejadorAsincrono";
import { profileLimiter } from "../../intermediarios/limiteTasa";
import { manejadorObtenerCuenta, manejadorBloqueoTarjeta, manejadorPagoTarjeta, manejadorRevelarCvv, manejadorReporteTarjeta, manejadorDeudaDemo } from "./cuenta.controlador";

export const accountRouter = Router();

accountRouter.get("/", requerirAutenticacion, asyncHandler(manejadorObtenerCuenta));
accountRouter.post("/card-block", requerirAutenticacion, asyncHandler(manejadorBloqueoTarjeta));
accountRouter.post("/card-report", requerirAutenticacion, profileLimiter, asyncHandler(manejadorReporteTarjeta));
accountRouter.post("/demo-card-debt", requerirAutenticacion, profileLimiter, asyncHandler(manejadorDeudaDemo));
accountRouter.post("/pay-card", requerirAutenticacion, asyncHandler(manejadorPagoTarjeta));
accountRouter.post("/reveal-cvv", requerirAutenticacion, profileLimiter, asyncHandler(manejadorRevelarCvv));
