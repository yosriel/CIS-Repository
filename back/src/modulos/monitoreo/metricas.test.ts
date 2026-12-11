import express from "express";
import request from "supertest";
import { crearMetricsRouter, registrarMetricasHttp } from "./metricas";

describe("métricas protegidas de aplicación", () => {
  const token = "token-de-prueba-con-32-caracteres-minimo";
  const app = express().use(registrarMetricasHttp, crearMetricsRouter(token));

  it("oculta la ruta si falta o no coincide el token", async () => {
    const sinToken = await request(app).get("/internal/metrics");
    const incorrecto = await request(app)
      .get("/internal/metrics")
      .set("Authorization", "Bearer token-invalido-con-longitud-suficiente");

    expect(sinToken.status).toBe(404);
    expect(incorrecto.status).toBe(404);
    expect(sinToken.text).toBe("");
    expect(incorrecto.text).toBe("");
  });

  it("publica recursos y eventos HTTP sin incluir parámetros de consulta", async () => {
    const respuesta = await request(app)
      .get("/internal/metrics?dato-privado=no-debe-aparecer")
      .set("Authorization", `Bearer ${token}`);

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers["cache-control"]).toBe("no-store");
    expect(respuesta.text).toContain("process_resident_memory_bytes ");
    expect(respuesta.text).toContain("process_filesystem_available_bytes ");
    expect(respuesta.text).toContain('http_requests_total{method="GET",route="/internal/metrics",status="404"} 2');
    expect(respuesta.text).not.toContain("dato-privado");
  });
});
