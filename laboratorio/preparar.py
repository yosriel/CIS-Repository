"""Genera una sola vez la configuración privada de Docker Compose."""
import os
import secrets
import tempfile
from pathlib import Path

ruta = Path(__file__).resolve().parents[1] / ".env.laboratorio"
campos = (
    "LAB_DB_PASSWORD", "LAB_ACCESS_SECRET", "LAB_REFRESH_SECRET",
    "LAB_ENCRYPTION_KEY", "LAB_MONITORING_TOKEN",
)
try:
    with os.fdopen(os.open(ruta, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as configuracion:
        configuracion.writelines(f"{var}={secrets.token_hex(32)}\n" for var in campos)
except FileExistsError:
    valores = ruta.read_text(encoding="utf-8").splitlines()
    presentes = {linea.split("=", 1)[0] for linea in valores if "=" in linea and not linea.lstrip().startswith("#")}
    nuevos = [campo for campo in campos if campo not in presentes]
    if nuevos:
        with ruta.open("a", encoding="utf-8") as configuracion:
            configuracion.writelines(f"{campo}={secrets.token_hex(32)}\n" for campo in nuevos)
        os.chmod(ruta, 0o600)
        print("Se añadieron secretos faltantes a .env.laboratorio.")
    else:
        print("La configuración existente se conservó.")
else:
    print("Creada .env.laboratorio con permisos privados.")
os.chmod(ruta, 0o600)
configuracion = {
    linea.split("=", 1)[0]: linea.split("=", 1)[1]
    for linea in ruta.read_text(encoding="utf-8").splitlines()
    if "=" in linea and not linea.lstrip().startswith("#")
}
carpeta_secretos = ruta.parent / ".lab-secrets"
carpeta_secretos.mkdir(mode=0o700, exist_ok=True)
os.chmod(carpeta_secretos, 0o700)
secreto = carpeta_secretos / "monitoring_token"
with tempfile.NamedTemporaryFile(
    dir=carpeta_secretos, mode="w", encoding="utf-8", delete=False,
) as temporal:
    temporal.write(configuracion["LAB_MONITORING_TOKEN"] + "\n")
# La carpeta es privada y el archivo montado es legible para Prometheus.
os.chmod(temporal.name, 0o444)
os.replace(temporal.name, secreto)
