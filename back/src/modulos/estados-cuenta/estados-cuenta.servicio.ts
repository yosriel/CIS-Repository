import { randomUUID } from "node:crypto";
import { Prisma, type Transaction } from "../../generado/prisma/client";
import PDFDocument from "pdfkit";
import { ErrorHttp } from "../../intermediarios/manejadorErrores";
import { inicioMesLima } from "../../libreria/fechasLima";
import { prisma } from "../../libreria/prisma";
import { enviarCorreo } from "../verificacion/correo";
import { actualizarReservasVencidas } from "../retiros/retiros.servicio";

const moneda = new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" });
const fecha = new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima" });
const maxMovimientos = 5000;

function generarPdf(periodo: string, cuenta: string, movimientos: Transaction[], saldoCierre: Prisma.Decimal, fechaSaldo: Date, password: string) {
  const documento = new PDFDocument({
    pdfVersion: "1.7ext3",
    userPassword: password,
    ownerPassword: randomUUID(),
    margin: 48,
    size: "A4",
    info: { Title: "Estado de cuenta NovaBank" },
  });

  return new Promise<Buffer>((resolve, reject) => {
    const partes: Buffer[] = [];
    documento.on("data", (parte: Buffer) => partes.push(parte));
    documento.once("error", reject);
    documento.once("end", () => resolve(Buffer.concat(partes)));

    documento.fontSize(21).text("NovaBank · Estado de cuenta");
    documento.fontSize(12).text(`Cuenta terminada en ${cuenta.slice(-4)} · ${periodo}`).moveDown();
    let abonos = new Prisma.Decimal(0);
    let cargos = new Prisma.Decimal(0);

    for (const movimiento of movimientos) {
      if (movimiento.kind === "CREDIT") abonos = abonos.plus(movimiento.amount);
      else cargos = cargos.plus(movimiento.amount);
    }
    const saldoApertura = saldoCierre.minus(abonos).plus(cargos);
    documento.fontSize(12).text("Resumen del período");
    documento.fontSize(10)
      .text(`Saldo de apertura: ${moneda.format(Number(saldoApertura))}`)
      .text(`Total de abonos: ${moneda.format(Number(abonos))}`)
      .text(`Total de cargos: ${moneda.format(Number(cargos))}`)
      .text(`Saldo disponible al ${fecha.format(fechaSaldo)}: ${moneda.format(Number(saldoCierre))}`).moveDown();

    documento.fontSize(10);
    for (const movimiento of movimientos) {
      const signo = movimiento.kind === "CREDIT" ? "+" : "-";
      const nombre = movimiento.name.replace(/[\x00-\x1f\x7f]/g, " ");
      documento.text(`${fecha.format(movimiento.createdAt)}  ${nombre}  ${signo}${moneda.format(Number(movimiento.amount))}`);
    }
    if (!movimientos.length) documento.text("No se registraron movimientos durante este mes.");
    documento.end();
  });
}

export async function enviarEstadoCuenta(userId: string, anio: number, mes: number) {
  const desde = inicioMesLima(anio, mes);
  const hasta = inicioMesLima(anio, mes + 1);
  if (desde.getTime() > Date.now()) throw new ErrorHttp(400, "El mes seleccionado aún no comienza");

  const encontrada = await prisma.account.findUnique({ where: { userId }, include: { user: { select: { email: true, dni: true } } } });
  if (!encontrada) throw new ErrorHttp(404, "Cuenta no encontrada");
  const usuario = encontrada.user;
  const cuenta = await actualizarReservasVencidas(encontrada);
  if (!usuario.dni) throw new ErrorHttp(409, "No hay un DNI asociado para proteger el estado de cuenta");
  if (hasta <= cuenta.createdAt) throw new ErrorHttp(400, "El mes es anterior a la apertura de la cuenta");

  const ahora = new Date();
  const limitePeriodo = hasta > ahora ? ahora : hasta;
  const fechaSaldo = hasta > ahora ? ahora : new Date(hasta.getTime() - 1);
  const movimientos = await prisma.transaction.findMany({
    where: { accountId: cuenta.id, createdAt: { gte: desde, lt: limitePeriodo } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: maxMovimientos + 1,
  });
  if (movimientos.length > maxMovimientos) throw new ErrorHttp(422, "El período supera el máximo de movimientos por archivo");

  // Reconstruye el saldo al cierre del período desde el saldo contable actual,
  // revirtiendo los movimientos posteriores y las reservas de retiro aún vigentes.
  const [posteriores, reservasPosteriores] = await Promise.all([
    prisma.transaction.groupBy({
      by: ["kind"],
      where: { accountId: cuenta.id, createdAt: { gte: limitePeriodo } },
      _sum: { amount: true },
    }),
    prisma.withdrawal.aggregate({
      where: { accountId: cuenta.id, createdAt: { gte: limitePeriodo }, cancelledAt: null, expiresAt: { gt: ahora } },
      _sum: { amount: true },
    }),
  ]);
  const netoPosterior = posteriores.reduce((neto, fila) => {
    const monto = new Prisma.Decimal(fila._sum.amount ?? 0);
    return fila.kind === "CREDIT" ? neto.plus(monto) : neto.minus(monto);
  }, new Prisma.Decimal(0));
  const saldoCierre = cuenta.availableBalance.minus(netoPosterior).plus(reservasPosteriores._sum.amount ?? 0);

  const periodo = `${anio}-${String(mes).padStart(2, "0")}`;
  const pdf = await generarPdf(periodo, cuenta.accountNumber, movimientos, saldoCierre, fechaSaldo, usuario.dni);
  await enviarCorreo(
    usuario.email,
    `Estado de cuenta NovaBank · ${periodo}`,
    "<p>Adjuntamos el estado de cuenta que solicitaste en NovaBank. Ábrelo con tu número de DNI.</p>",
    [{ name: `novabank-${periodo}.pdf`, content: pdf.toString("base64") }]
  );
}
