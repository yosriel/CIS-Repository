"""Comparación local de rostros, sin persistencia ni salida a Internet."""
import argparse
import base64
import binascii
import json
import math
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import cv2
import numpy as np

MAX_CUERPO = 8 * 1024 * 1024
UMBRAL = 0.363
cv2.setNumThreads(1)
MODELOS = Path(__file__).resolve().parent
DETECTOR = cv2.FaceDetectorYN.create(str(MODELOS / "yunet.onnx"), "", (320, 320))
RECONOCEDOR = cv2.FaceRecognizerSF.create(str(MODELOS / "sface.onnx"), "")


def caracteristicas(imagen):
    datos = base64.b64decode(imagen, validate=True)
    # La API privada envía JPEG normalizado con dimensiones máximas de 1024.
    if not datos.startswith(b"\xff\xd8\xff"):
        raise ValueError("JPEG requerido")
    foto = cv2.imdecode(np.frombuffer(datos, np.uint8), cv2.IMREAD_COLOR)
    if foto is None or max(foto.shape[:2]) > 1024:
        raise ValueError("Resolución no admitida")
    lado = max(foto.shape[:2])
    if lado > 640:
        escala = 640 / lado
        foto = cv2.resize(foto, None, fx=escala, fy=escala, interpolation=cv2.INTER_AREA)
    alto, ancho = foto.shape[:2]
    DETECTOR.setInputSize((ancho, alto))
    _, rostros = DETECTOR.detect(foto)
    if rostros is None or len(rostros) != 1:
        raise ValueError("Se requiere un rostro")
    alineado = RECONOCEDOR.alignCrop(foto, rostros[0])
    return RECONOCEDOR.feature(alineado)


class Comparador(BaseHTTPRequestHandler):
    timeout = 10

    def responder(self, estado, datos):
        cuerpo = json.dumps(datos, allow_nan=False).encode()
        self.send_response(estado)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

    def do_GET(self):
        if self.path == "/health":
            self.responder(200, {"status": "ok"})
        else:
            self.responder(404, {"error": "Ruta inexistente"})

    def do_POST(self):
        if self.path != "/compare":
            self.responder(404, {"error": "Ruta inexistente"})
            return
        try:
            longitud = int(self.headers.get("Content-Length", "0"))
            if not 0 < longitud <= MAX_CUERPO:
                self.responder(413, {"error": "Tamaño inválido"})
                return
            datos = json.loads(self.rfile.read(longitud))
            primera = caracteristicas(datos["first"])
            segunda = caracteristicas(datos["second"])
            score = RECONOCEDOR.match(primera, segunda, cv2.FaceRecognizerSF_FR_COSINE)
            if not math.isfinite(score):
                raise ValueError("Similitud inválida")
        except (ValueError, TypeError, KeyError, binascii.Error, cv2.error):
            self.responder(422, {"error": "Se requiere un rostro claro por imagen"})
            return
        self.responder(200, {"matched": score >= UMBRAL, "confidence": score, "threshold": UMBRAL})


if __name__ == "__main__":
    opciones = argparse.ArgumentParser()
    opciones.add_argument("--host", default="127.0.0.1")
    args = opciones.parse_args()
    HTTPServer((args.host, 8080), Comparador).serve_forever()
