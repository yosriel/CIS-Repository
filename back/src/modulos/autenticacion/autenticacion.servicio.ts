import { esHashBcrypt, hashearContrasena, verificarContrasena } from "../../libreria/contrasenas";
import { prisma } from "../../libreria/prisma";
import { ErrorHttp } from "../../intermediarios/manejadorErrores";
import {
  generarTokenRefresco,
  hashearToken,
  ttlRefrescoAFecha,
  firmarTokenAcceso,
} from "../../libreria/jwt";
import type {
  EntradaLoginFacial,
  EntradaLogin,
  EntradaConfirmarRestablecerContrasena,
  EntradaSolicitarRestablecerContrasena,
  EntradaRegistro,
} from "./autenticacion.validadores";
import { solicitarOtpRestablecerContrasena, verificarOtpRestablecerContrasena, verificarOtpRegistro, verificarOtpRegistroPrevio } from "../verificacion/otp.servicio";
import { verificarDniRegistro } from "../dni/dni.servicio";
import { crearCuentaParaUsuario } from "../cuenta/cuenta.servicio";
import { sembrarBeneficiariosPorDefecto } from "../destinatarios/destinatarios.servicio";
import { compareFaces } from "../verificacion/rostro.servicio";
import { descargarReferenciaFacial, subirReferenciaFacial } from "../../libreria/cloudinary";
import { registrarAuditoria } from "../auditoria/auditoria.servicio";
import type { MetaSolicitud } from "../../libreria/metaSolicitud";
import { env } from "../../configuracion/entorno";
import { guardarReferenciaLocal, leerReferenciaLocal } from "../../libreria/referenciaLocal";

const MAX_INTENTOS_FALLIDOS = 5;
const DURACION_BLOQUEO_MS = 15 * 60 * 1000;

function aUsuarioPublico(usuario: { id: string; email: string; fullName: string; phone: string | null; dni: string | null }) {
  return { id: usuario.id, email: usuario.email, fullName: usuario.fullName, phone: usuario.phone, dni: usuario.dni };
}

async function emitirParDeTokens(idUsuario: string, correo: string, metaSolicitud: MetaSolicitud) {
  const accessToken = firmarTokenAcceso({ sub: idUsuario, email: correo });
  const refreshToken = generarTokenRefresco();

  await prisma.refreshToken.create({
    data: {
      userId: idUsuario,
      tokenHash: hashearToken(refreshToken),
      expiresAt: ttlRefrescoAFecha(),
      ip: metaSolicitud.ip,
      userAgent: metaSolicitud.userAgent,
    },
  });

  return { accessToken, refreshToken };
}

export async function registrar(entrada: EntradaRegistro, metaSolicitud: MetaSolicitud) {
  const existente = await prisma.user.findUnique({ where: { email: entrada.email } });
  if (existente) {
    throw new ErrorHttp(409, "Ya existe una cuenta con ese correo");
  }

  if (env.DNI_PROVIDER_TOKEN && !env.isLab) {
    if (!entrada.dni || !/^\d{8}$/.test(entrada.dni)) {
      throw new ErrorHttp(422, "El DNI debe tener 8 dígitos");
    }
    await verificarOtpRegistroPrevio(entrada.email, entrada.otpCode);
    await verificarDniRegistro(entrada.dni, entrada.fullName);
  }
  await verificarOtpRegistro(entrada.email, entrada.otpCode);

  const hashContrasena = await hashearContrasena(entrada.password);

  // La cuenta (saldo/tarjeta/historial de transacciones) es esencial para
  // que la app funcione, así que se crea de forma atómica junto con el
  // usuario — si cualquiera de las dos falla, ambas se revierten en vez de
  // dejar un usuario sin cuenta.
  const usuario = await prisma.$transaction(async (tx) => {
    const creado = await tx.user.create({
      data: {
        email: entrada.email,
        passwordHash: hashContrasena,
        fullName: entrada.fullName,
        phone: entrada.phone,
        dni: entrada.dni,
      },
    });
    await crearCuentaParaUsuario(tx, creado.id);
    await sembrarBeneficiariosPorDefecto(tx, creado.id);
    return creado;
  });

  // Mejor esfuerzo: no se necesita una referencia facial para tener una
  // cuenta, solo para usar el login con Face ID después. No se debe fallar
  // el registro por esto.
  if (entrada.dniPhoto && entrada.selfie) {
    try {
      const guardarReferencia = env.isLab ? guardarReferenciaLocal : subirReferenciaFacial;
      const [urlFotoDni, urlFotoSelfie] = await Promise.all([
        guardarReferencia(entrada.dniPhoto, `${usuario.id}-dni`),
        guardarReferencia(entrada.selfie, `${usuario.id}-selfie`),
      ]);
      await prisma.faceReference.create({ data: { userId: usuario.id, dniPhotoUrl: urlFotoDni, selfiePhotoUrl: urlFotoSelfie } });
    } catch (error) {
      console.error("No se pudo guardar la referencia facial", error instanceof Error ? error.name : "");
    }
  }

  const tokens = await emitirParDeTokens(usuario.id, usuario.email, metaSolicitud);
  await registrarAuditoria({ userId: usuario.id, category: "SESION", action: "register", meta: metaSolicitud });
  return { user: aUsuarioPublico(usuario), ...tokens };
}

type RegistroUsuario = Awaited<ReturnType<typeof prisma.user.findUnique>>;

// Compartido entre el login con contraseña y el login con Face ID — el
// bloqueo debe aplicarse sin importar qué factor esté intentando un
// atacante, o Face ID se vuelve una puerta trasera alrededor de la
// protección contra fuerza bruta.
async function verificarLoginPermitido(usuario: NonNullable<RegistroUsuario>, metaSolicitud: MetaSolicitud) {
  if (usuario.lockedUntil && usuario.lockedUntil > new Date()) {
    await prisma.loginEvent.create({
      data: { userId: usuario.id, email: usuario.email, result: "ACCOUNT_LOCKED", ip: metaSolicitud.ip, userAgent: metaSolicitud.userAgent },
    });
    await registrarAuditoria({ userId: usuario.id, category: "SESION", action: "login_blocked_locked", success: false, meta: metaSolicitud });
    throw new ErrorHttp(423, "Cuenta bloqueada temporalmente por demasiados intentos fallidos", {
      lockedUntil: usuario.lockedUntil.toISOString(),
    });
  }

  if (!usuario.isActive) {
    await prisma.loginEvent.create({
      data: { userId: usuario.id, email: usuario.email, result: "ACCOUNT_INACTIVE", ip: metaSolicitud.ip, userAgent: metaSolicitud.userAgent },
    });
    await registrarAuditoria({ userId: usuario.id, category: "SESION", action: "login_blocked_inactive", success: false, meta: metaSolicitud });
    throw new ErrorHttp(403, "Cuenta inactiva");
  }
}

async function registrarIntentoFallido(usuario: NonNullable<RegistroUsuario>, metaSolicitud: MetaSolicitud, errorInvalido: () => ErrorHttp) {
  const intentosFallidos = usuario.failedLoginAttempts + 1;
  const debeBloquear = intentosFallidos >= MAX_INTENTOS_FALLIDOS;
  const bloqueadoHasta = debeBloquear ? new Date(Date.now() + DURACION_BLOQUEO_MS) : null;

  await prisma.user.update({
    where: { id: usuario.id },
    data: { failedLoginAttempts: debeBloquear ? 0 : intentosFallidos, lockedUntil: bloqueadoHasta },
  });
  await prisma.loginEvent.create({
    data: {
      userId: usuario.id,
      email: usuario.email,
      result: debeBloquear ? "ACCOUNT_LOCKED" : "INVALID_CREDENTIALS",
      ip: metaSolicitud.ip,
      userAgent: metaSolicitud.userAgent,
    },
  });
  await registrarAuditoria({
    userId: usuario.id,
    category: "SESION",
    action: debeBloquear ? "login_failed_now_locked" : "login_failed",
    success: false,
    metadata: { failedLoginAttempts: intentosFallidos },
    meta: metaSolicitud,
  });

  if (debeBloquear) {
    throw new ErrorHttp(423, "Cuenta bloqueada temporalmente por demasiados intentos fallidos", {
      lockedUntil: bloqueadoHasta!.toISOString(),
    });
  }
  throw errorInvalido();
}

async function registrarLoginExitoso(usuario: NonNullable<RegistroUsuario>, metaSolicitud: MetaSolicitud, metodo: "password" | "face_id") {
  await prisma.user.update({
    where: { id: usuario.id },
    data: { failedLoginAttempts: 0, lockedUntil: null },
  });
  await prisma.loginEvent.create({
    data: { userId: usuario.id, email: usuario.email, result: "SUCCESS", ip: metaSolicitud.ip, userAgent: metaSolicitud.userAgent },
  });
  await registrarAuditoria({ userId: usuario.id, category: "SESION", action: "login_success", metadata: { method: metodo }, meta: metaSolicitud });
}

export async function iniciarSesion(entrada: EntradaLogin, metaSolicitud: MetaSolicitud) {
  const usuario = await prisma.user.findUnique({ where: { email: entrada.email } });

  const errorCredencialesInvalidas = () => new ErrorHttp(401, "Correo o contraseña incorrectos");

  if (!usuario) {
    await prisma.loginEvent.create({
      data: { email: entrada.email, result: "INVALID_CREDENTIALS", ip: metaSolicitud.ip, userAgent: metaSolicitud.userAgent },
    });
    await registrarAuditoria({
      category: "SESION",
      action: "login_failed_unknown_email",
      success: false,
      description: entrada.email,
      meta: metaSolicitud,
    });
    throw errorCredencialesInvalidas();
  }

  await verificarLoginPermitido(usuario, metaSolicitud);

  const coincideContrasena = await verificarContrasena(entrada.password, usuario.passwordHash);
  if (!coincideContrasena) {
    await registrarIntentoFallido(usuario, metaSolicitud, errorCredencialesInvalidas);
  }

  if (esHashBcrypt(usuario.passwordHash) && Buffer.byteLength(entrada.password) <= 72) {
    await prisma.user.updateMany({
      where: { id: usuario.id, passwordHash: usuario.passwordHash },
      data: { passwordHash: await hashearContrasena(entrada.password) },
    });
  }

  await registrarLoginExitoso(usuario, metaSolicitud, "password");

  const tokens = await emitirParDeTokens(usuario.id, usuario.email, metaSolicitud);
  return { user: aUsuarioPublico(usuario), ...tokens };
}

export async function verificarContrasenaActual(idUsuario: string, password: string) {
  const usuario = await prisma.user.findUnique({ where: { id: idUsuario, isActive: true }, select: { passwordHash: true } });
  if (!usuario || !(await verificarContrasena(password, usuario.passwordHash))) {
    throw new ErrorHttp(401, "La contraseña no es correcta");
  }
}

export async function iniciarSesionConRostro(entrada: EntradaLoginFacial, metaSolicitud: MetaSolicitud) {
  const usuario = await prisma.user.findUnique({ where: { email: entrada.email }, include: { faceReference: true } });

  const errorInvalido = () => new ErrorHttp(401, "No pudimos verificar tu identidad");

  if (!usuario) {
    await prisma.loginEvent.create({
      data: { email: entrada.email, result: "INVALID_CREDENTIALS", ip: metaSolicitud.ip, userAgent: metaSolicitud.userAgent },
    });
    await registrarAuditoria({
      category: "SESION",
      action: "login_failed_unknown_email",
      success: false,
      description: entrada.email,
      metadata: { method: "face_id" },
      meta: metaSolicitud,
    });
    throw errorInvalido();
  }

  await verificarLoginPermitido(usuario, metaSolicitud);

  if (!usuario.faceReference) {
    throw new ErrorHttp(400, "Face ID no está configurado para esta cuenta, usa tu contraseña");
  }

  // Se compara contra las dos fotos de referencia (foto del DNI + selfie de
  // verificación) y se usa la que dé la señal más fuerte — cada foto de
  // referencia tiene iluminación y ángulos distintos. Si la selfie de
  // registro coincide, se evita descargar y procesar el documento de nuevo.
  const leerReferencia = env.isLab ? leerReferenciaLocal : descargarReferenciaFacial;
  const selfie = { base64: entrada.selfie };
  const contraSelfie = await compareFaces(selfie, { base64: await leerReferencia(usuario.faceReference.selfiePhotoUrl) });
  if (!contraSelfie.matched && !(await compareFaces(
    selfie, { base64: await leerReferencia(usuario.faceReference.dniPhotoUrl) },
  )).matched) {
    await registrarIntentoFallido(usuario, metaSolicitud, errorInvalido);
  }

  await registrarLoginExitoso(usuario, metaSolicitud, "face_id");

  const tokens = await emitirParDeTokens(usuario.id, usuario.email, metaSolicitud);
  return { user: aUsuarioPublico(usuario), ...tokens };
}

export async function refrescarSesion(refreshToken: string, metaSolicitud: MetaSolicitud) {
  const hashDelToken = hashearToken(refreshToken);
  const guardado = await prisma.refreshToken.findUnique({ where: { tokenHash: hashDelToken }, include: { user: true } });

  if (!guardado || guardado.revokedAt || guardado.expiresAt < new Date()) {
    // Si se reproduce un token revocado/expirado, puede que esté robado —
    // por precaución se revocan todas las demás sesiones activas de este
    // usuario (detección de reutilización).
    if (guardado?.userId) {
      await prisma.refreshToken.updateMany({
        where: { userId: guardado.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    throw new ErrorHttp(401, "Sesión inválida, inicia sesión nuevamente");
  }

  const nuevoRefreshToken = generarTokenRefresco();
  const nuevoHashToken = hashearToken(nuevoRefreshToken);

  await prisma.$transaction([
    prisma.refreshToken.update({
      where: { id: guardado.id },
      data: { revokedAt: new Date(), replacedByTokenHash: nuevoHashToken },
    }),
    prisma.refreshToken.create({
      data: {
        userId: guardado.userId,
        tokenHash: nuevoHashToken,
        expiresAt: ttlRefrescoAFecha(),
        ip: metaSolicitud.ip,
        userAgent: metaSolicitud.userAgent,
      },
    }),
  ]);

  const accessToken = firmarTokenAcceso({ sub: guardado.user.id, email: guardado.user.email });
  return { accessToken, refreshToken: nuevoRefreshToken, user: aUsuarioPublico(guardado.user) };
}

export async function solicitarRestablecerContrasena(entrada: EntradaSolicitarRestablecerContrasena) {
  const usuario = await prisma.user.findUnique({ where: { email: entrada.email } });

  // A propósito revela que *algo* está mal con este correo (sin decir si no
  // está registrado, está inactivo, u otra razón) para que la app pueda
  // detener el flujo aquí en vez de fingir que se envió un código. Es una
  // decisión de producto que se sacrifica frente al endurecimiento
  // tradicional contra enumeración de usuarios (una respuesta 204 genérica
  // siempre) — el mensaje es intencionalmente vago para no confirmar cuál
  // caso específico aplica.
  if (!usuario || !usuario.isActive) {
    throw new ErrorHttp(404, "Esta cuenta no está disponible en este momento.");
  }

  await solicitarOtpRestablecerContrasena(entrada.email);
}

export async function confirmarRestablecerContrasena(entrada: EntradaConfirmarRestablecerContrasena) {
  await verificarOtpRestablecerContrasena(entrada.email, entrada.code);

  const usuario = await prisma.user.findUnique({ where: { email: entrada.email } });
  if (!usuario) {
    throw new ErrorHttp(400, "No se pudo restablecer la contraseña, solicita un nuevo código");
  }

  const hashContrasena = await hashearContrasena(entrada.newPassword);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: usuario.id },
      data: { passwordHash: hashContrasena, failedLoginAttempts: 0, lockedUntil: null },
    }),
    // Restablecer la contraseña es una señal fuerte de que cualquier sesión
    // existente puede que ya no sea del titular de la cuenta — se cierra la
    // sesión en todos los dispositivos, igual que un refresh token robado
    // lo dispara en refrescarSesion() arriba.
    prisma.refreshToken.updateMany({
      where: { userId: usuario.id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  await registrarAuditoria({ userId: usuario.id, category: "SESION", action: "password_reset_confirmed" });
}

export async function cerrarSesion(refreshToken: string, metaSolicitud: MetaSolicitud) {
  const hashDelToken = hashearToken(refreshToken);
  const guardado = await prisma.refreshToken.findUnique({ where: { tokenHash: hashDelToken } });

  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashDelToken, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  if (guardado?.userId) {
    await registrarAuditoria({ userId: guardado.userId, category: "SESION", action: "logout", meta: metaSolicitud });
  }
}
