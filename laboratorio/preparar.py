"""Genera una sola vez la configuración privada de Docker Compose."""
import os
import secrets
from pathlib import Path

ruta = Path(__file__).resolve().parents[1] / ".env.laboratorio"
campos = ("LAB_DB_PASSWORD", "LAB_ACCESS_SECRET", "LAB_REFRESH_SECRET", "LAB_ENCRYPTION_KEY")
try:
    with os.fdopen(os.open(ruta, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as configuracion:
        configuracion.writelines(f"{var}={secrets.token_hex(32)}\n" for var in campos)
except FileExistsError:
    print("La configuración existente se conservó.")
else:
    print("Creada .env.laboratorio con permisos privados.")
