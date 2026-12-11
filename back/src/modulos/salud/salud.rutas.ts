import { Router } from "express";
import { prisma } from "../../libreria/prisma";
import { asyncHandler } from "../../libreria/manejadorAsincrono";

export const healthRouter = Router();

healthRouter.get("/health", (_peticion, respuesta) => {
  respuesta.json({ status: "ok" });
});

healthRouter.get(
  "/health/db",
  asyncHandler(async (_peticion, respuesta) => {
    respuesta.set("Cache-Control", "no-store");
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      respuesta.status(503).json({ status: "unavailable", db: "unavailable" });
      return;
    }
    respuesta.json({ status: "ok", db: "connected" });
  })
);
