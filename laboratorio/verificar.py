"""Prueba los flujos de NovaBank y Mailpit contra Docker Compose en loopback."""
import argparse
import base64
import json
import os
import re
import secrets
import time
from datetime import datetime
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

API = f"http://127.0.0.1:{int(os.getenv('LAB_API_PORT', '3300'))}"
MAIL = f"http://127.0.0.1:{int(os.getenv('LAB_MAIL_PORT', '8025'))}"


def solicitar(base, ruta, cuerpo=None, token=None, estado=200):
    headers = {"Content-Type": "application/json"} if cuerpo is not None else {}
    if token:
        headers["Authorization"] = "Bearer " + token
    datos = json.dumps(cuerpo).encode() if cuerpo is not None else None
    try:
        respuesta = urlopen(Request(base + ruta, data=datos, headers=headers), timeout=15)
    except HTTPError as error:
        respuesta = error
    with respuesta:
        if respuesta.status != estado:
            raise RuntimeError(f"{ruta}: se esperaba HTTP {estado}, llegó {respuesta.status}")
        contenido = respuesta.read()
    return json.loads(contenido) if contenido else None


def mensajes(destinatario):
    return solicitar(MAIL, "/api/v1/search?query=" + quote("to:" + destinatario))["messages"]


def correo_nuevo(destinatario, vistos):
    for _ in range(12):
        for mensaje in mensajes(destinatario):
            if mensaje["ID"] not in vistos:
                vistos.add(mensaje["ID"])
                return solicitar(MAIL, "/api/v1/message/" + mensaje["ID"])
        time.sleep(0.25)
    raise RuntimeError("No llegó el mensaje esperado al buzón de pruebas")


def extraer_otp(mensaje):
    digitos = re.findall(r'<td class="nb-digit"[^>]*>(\d)</td>', mensaje["HTML"])
    if len(digitos) != 6:
        raise RuntimeError("El mensaje no contiene un OTP de seis dígitos")
    return "".join(digitos)


def verificar(foto=None):
    solicitar(API, "/health/db")
    assert solicitar(API, "/api/dni/00000001")["fullName"] == "Alex Demo CIS"
    solicitar(API, "/api/dni/00000003", estado=404)
    solicitar(API, "/api/account", estado=401)
    correo = f"cis-{secrets.token_hex(6)}@example.test"
    clave = "Aa9!" + secrets.token_hex(16)
    vistos = set()
    solicitar(API, "/api/verification/otp/request", {"email": correo}, estado=204)
    otp = extraer_otp(correo_nuevo(correo, vistos))
    incorrecto = "000000" if otp != "000000" else "999999"
    solicitar(API, "/api/verification/otp/verify", {"email": correo, "code": incorrecto}, estado=400)
    registro = {"email": correo, "password": clave, "fullName": "Alex Demo CIS", "otpCode": otp}
    if foto:
        prueba = {"dni": "00000001", "selfie": foto, "dniPhoto": foto}
        assert solicitar(API, "/api/verification/face-match", prueba)["matched"]
        registro.update(selfie=foto, dniPhoto=foto)
    cuenta = solicitar(API, "/api/auth/register", registro, estado=201)
    assert solicitar(API, "/api/account", token=cuenta["accessToken"])["availableBalance"] > 0
    if foto:
        assert solicitar(API, "/api/auth/face-login", {"email": correo, "selfie": foto})["user"]["id"] == cuenta["user"]["id"]
    token = solicitar(API, "/api/auth/login", {"email": correo, "password": clave})["accessToken"]
    catalogo = solicitar(API, "/api/bills/catalog", token=token)
    assert len(catalogo["items"]) >= 5
    recibo = solicitar(API, "/api/bills/affiliate", {"billerKey": "luz-demo", "supplyNumber": "10000001"}, token)
    solicitar(API, f"/api/bills/{recibo['id']}/pay", {}, token)
    solicitar(API, "/api/transactions/spending", token=token)
    fecha = datetime.now(ZoneInfo("America/Lima"))
    solicitar(API, "/api/statements/send", {
        "month": fecha.month, "year": fecha.year, "password": "CisSoloPrueba2026",
    }, token, estado=204)
    adjuntos = correo_nuevo(correo, vistos)["Attachments"]
    assert any(archivo["FileName"].lower().endswith(".pdf") for archivo in adjuntos)
    solicitar(API, "/api/auth/password-reset/request", {"email": correo}, estado=204)
    recuperacion = extraer_otp(correo_nuevo(correo, vistos))
    nueva_clave = "Cc5!" + secrets.token_hex(16)
    solicitar(API, "/api/auth/password-reset/confirm", {
        "email": correo, "code": recuperacion, "newPassword": nueva_clave,
    }, estado=204)
    solicitar(API, "/api/auth/login", {"email": correo, "password": clave}, estado=401)
    par = solicitar(API, "/api/auth/login", {"email": correo, "password": nueva_clave})
    solicitar(API, "/api/auth/logout", {"refreshToken": par["refreshToken"]}, estado=204)
    print("Verificados: DNI de prueba, autorización, OTP, registro, saldo, pago ficticio, PDF, recuperación y cierre.")
    if foto:
        print("Verificados: comparación facial y acceso facial con referencias cifradas.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rostro", type=Path, help="Imagen sintética de una sola cara")
    args = parser.parse_args()
    foto = base64.b64encode(args.rostro.read_bytes()).decode() if args.rostro else None
    verificar(foto)
