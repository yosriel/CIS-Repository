const userFindUnique = jest.fn();
const loginEventCreate = jest.fn();
const userUpdate = jest.fn();
const refreshFindUnique = jest.fn();
const refreshUpdateMany = jest.fn();

jest.mock("../../libreria/prisma", () => ({
  prisma: {
    user: { findUnique: userFindUnique, update: userUpdate },
    loginEvent: { create: loginEventCreate },
    refreshToken: {
      findUnique: refreshFindUnique,
      updateMany: refreshUpdateMany,
      update: jest.fn(),
      create: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

jest.mock("../verificacion/otp.servicio", () => ({
  solicitarOtpRestablecerContrasena: jest.fn(),
  verificarOtpRestablecerContrasena: jest.fn(),
  verificarOtpRegistro: jest.fn(),
  verificarOtpRegistroPrevio: jest.fn(),
}));
jest.mock("../dni/dni.servicio", () => ({ verificarDniRegistro: jest.fn() }));
jest.mock("../cuenta/cuenta.servicio", () => ({ crearCuentaParaUsuario: jest.fn() }));
jest.mock("../verificacion/rostro.servicio", () => ({ compareFaces: jest.fn() }));
jest.mock("../../libreria/cloudinary", () => ({ subirReferenciaFacial: jest.fn() }));
jest.mock("../auditoria/auditoria.servicio", () => ({ registrarAuditoria: jest.fn() }));

import {
  cerrarSesion,
  iniciarSesion,
  iniciarSesionConRostro,
  refrescarSesion,
  registrar,
  solicitarRestablecerContrasena,
} from "./autenticacion.servicio";
import { env } from "../../configuracion/entorno";
import { ErrorHttp } from "../../intermediarios/manejadorErrores";
import { verificarDniRegistro } from "../dni/dni.servicio";
import { verificarOtpRegistro, verificarOtpRegistroPrevio } from "../verificacion/otp.servicio";

const meta = { ip: "127.0.0.1", userAgent: "Jest" };

describe("servicio de autenticación", () => {
  beforeEach(() => jest.clearAllMocks());

  it("verifica la posesión del correo antes de consultar el DNI", async () => {
    const original = env.DNI_PROVIDER_TOKEN;
    env.DNI_PROVIDER_TOKEN = "token-de-prueba";
    userFindUnique.mockResolvedValue(null);
    jest.mocked(verificarOtpRegistroPrevio).mockRejectedValueOnce(new ErrorHttp(400, "Código incorrecto"));
    try {
      await expect(registrar({
        email: "registro@example.test", fullName: "Una persona de prueba",
        password: "NovaTest2026", dni: "00000000", otpCode: "123456",
      }, meta)).rejects.toMatchObject({ status: 400 });
      expect(verificarDniRegistro).not.toHaveBeenCalled();
      expect(verificarOtpRegistro).not.toHaveBeenCalled();
    } finally {
      env.DNI_PROVIDER_TOKEN = original;
    }
  });

  it("rechaza login con un correo inexistente y registra el intento", async () => {
    userFindUnique.mockResolvedValue(null);

    await expect(iniciarSesion({ email: "missing@example.com", password: "x" }, meta)).rejects.toMatchObject({
      status: 401,
    });
    expect(loginEventCreate).toHaveBeenCalled();
  });

  it("rechaza login de una cuenta inactiva", async () => {
    userFindUnique.mockResolvedValue({
      id: "u1",
      email: "user@example.com",
      isActive: false,
      lockedUntil: null,
    });

    await expect(iniciarSesion({ email: "user@example.com", password: "x" }, meta)).rejects.toMatchObject({
      status: 403,
      message: "Cuenta inactiva",
    });
  });

  it("rechaza login facial sin referencia configurada", async () => {
    userFindUnique.mockResolvedValue({
      id: "u1",
      email: "user@example.com",
      isActive: true,
      lockedUntil: null,
      faceReference: null,
    });

    await expect(
      iniciarSesionConRostro({ email: "user@example.com", selfie: "a".repeat(100) }, meta)
    ).rejects.toMatchObject({ status: 400 });
  });

  it("rechaza refresh inexistente o expirado", async () => {
    refreshFindUnique.mockResolvedValue(null);

    await expect(refrescarSesion("token-inexistente", meta)).rejects.toMatchObject({ status: 401 });
  });

  it("rechaza recuperación para una cuenta no disponible", async () => {
    userFindUnique.mockResolvedValue({ isActive: false });

    await expect(
      solicitarRestablecerContrasena({ email: "inactive@example.com" })
    ).rejects.toMatchObject({ status: 404 });
  });

  it("revoca un refresh token al cerrar sesión", async () => {
    refreshFindUnique.mockResolvedValue({ userId: "u1" });

    await expect(cerrarSesion("token", meta)).resolves.toBeUndefined();
    expect(refreshUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ revokedAt: null }) })
    );
  });
});
