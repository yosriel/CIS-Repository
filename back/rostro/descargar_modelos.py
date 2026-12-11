"""Instala los modelos desde una revisión fija y valida sus huellas."""
import hashlib
from pathlib import Path
from urllib.request import urlopen

REVISION = "48b10fa505aeb51fbd127fc60a5c660040e823b7"
MODELOS = {
    "yunet.onnx": (
        "face_detection_yunet/face_detection_yunet_2023mar.onnx",
        "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4",
    ),
    "sface.onnx": (
        "face_recognition_sface/face_recognition_sface_2021dec_int8bq.onnx",
        "fb143eea07838aa532d1c95df5f69899974ea0140e1fba05e94204be13ed74ee",
    ),
}

for archivo, (modelo, sha256) in MODELOS.items():
    base = f"https://media.githubusercontent.com/media/opencv/opencv_zoo/{REVISION}/models"
    with urlopen(f"{base}/{modelo}", timeout=60) as respuesta:
        contenido = respuesta.read()
    if hashlib.sha256(contenido).hexdigest() != sha256:
        raise RuntimeError(f"Huella inesperada para {archivo}")
    Path(__file__).with_name(archivo).write_bytes(contenido)
