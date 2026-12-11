# Laboratorio local de NovaBank

Este entorno usa la API de CIS, una base independiente y servicios gratuitos para reproducir las pruebas. El perfil de Render sigue usando los proveedores configurados en el servidor. La app Android permanece en `front/`.

## Arranque

Se requiere Docker Engine con Compose v2 y Python 3 con las zonas horarias instaladas. Se probaron Docker Engine 29.10.2 y Compose 5.8.1. La descarga inicial de imágenes y modelos requiere conexión a Internet. La API usa Node.js 24.24.0, PostgreSQL 16 y un comparador OpenCV en Python 3.12.

Desde la raíz del repositorio:

```bash
python3 laboratorio/preparar.py
docker compose --env-file .env.laboratorio up --build -d --wait
docker compose --env-file .env.laboratorio ps
```

| Servicio | Dirección local |
|---|---|
| Salud de la API y PostgreSQL | http://127.0.0.1:3300/health/db |
| Buzón de Mailpit | http://127.0.0.1:8025 |
| Prometheus | http://127.0.0.1:9090 |

La API, el buzón y Prometheus se publican en loopback. La base, el comparador y Alertmanager se comunican por la red de Docker y carecen de puertos publicados. Los cambios de puerto se configuran en `.env.laboratorio`. Para los scripts Python, exporta los mismos puertos si usas valores distintos a los predeterminados. `docker compose --env-file .env.laboratorio down` retira los contenedores y conserva datos. Las referencias faciales del laboratorio quedan cifradas con AES-256-GCM en un volumen sin rutas públicas.

Prometheus recopila el endpoint autenticado `/internal/metrics` de la API y cAdvisor recoge CPU, memoria, filesystem y red por contenedor. El puerto de cAdvisor no se publica; consulta los recursos con `python3 laboratorio/monitoreo/capturar_metricas.py`, que falla si no encuentra alguna serie requerida. cAdvisor necesita acceso de lectura al filesystem, cgroups y socket de Docker del equipo; ejecuta este laboratorio sólo en un host controlado. La API exporta métricas sin datos personales y exige el token privado que genera `preparar.py`.

La capacidad y el espacio libre del sistema de archivos se verifican desde la API. Si el motor de almacenamiento de Docker omite el uso por contenedor, el reporte conserva esas mediciones e identifica la fuente.

El modo `NOVABANK_LAB=1` se admite exclusivamente en desarrollo. La consulta de documento expone los casos ficticios `00000001` y `00000002`. Mailpit captura OTP, mensajes de recuperación y estados de cuenta. El comparador utiliza YuNet y SFace con modelos de una revisión fija e integridad SHA-256. La comparación de similitud sirve para pruebas controladas de rostro. Verificar presencia, determinar identidad legal o habilitar biometría para usuarios reales requiere una integración evaluada para ese propósito. [Modelos de OpenCV](https://github.com/opencv/opencv_zoo/tree/48b10fa505aeb51fbd127fc60a5c660040e823b7/models).

## App Android

En una compilación de desarrollo de Expo para el emulador, usa `EXPO_PUBLIC_API_URL=http://10.0.2.2:3300` y los pasos de la [guía Android](../front/README.md). Abre el buzón en el equipo para introducir el OTP de esa sesión. El APK de distribución mantiene la conexión HTTPS configurada al compilarlo.

## Pruebas y monitoreo

```bash
python3 laboratorio/verificar.py
python3 laboratorio/verificar.py --rostro /ruta/a/un-retrato-sintetico.png
python3 laboratorio/verificar_continuidad.py
docker compose --env-file .env.laboratorio stats --no-stream
```

La prueba escalonada reproducible incluye estrés hasta 40 clientes y guarda el JSON en el directorio ignorado `laboratorio/artefactos/`:

```bash
python3 scripts/evaluar_rendimiento.py
```

Por defecto sólo carga el API local del Compose. Para una evaluación remota autorizada hay que configurar `ALLOW_REMOTE_LOAD=1` y `API_URL=https://.../health/db`; el script nunca ejecuta operaciones financieras. Sale con código 2 si un nivel incumple el 99 % de éxito o p95 <1 s, pero conserva los resultados para analizar el incumplimiento.

Para reproducir promoción de réplica y restauración lógica del APF4, se requiere Node.js 24, PostgreSQL 16 con `initdb`, `pg_ctl`, `pg_basebackup`, `pg_dump`, `pg_restore` y `psql` en el host:

```bash
cd back && npm ci && npm run build && cd ..
PG_BIN=/usr/lib/postgresql/16/bin python3 docs/evaluacion/continuidad_postgres.py \
  > laboratorio/artefactos/continuidad-postgres.json
```

El programa crea primario, réplica, base de restauración y API en directorios y puertos temporales con marcadores ficticios; detiene el primario, promociona la réplica y verifica escritura y restauración. No se conecta a Render ni a una base real.

La verificación usa correos bajo `example.test` y crea cuentas ficticias aleatorias. Con un retrato sintético comprueba la comparación y el acceso con la referencia guardada. El ensayo de continuidad realiza un respaldo lógico, lo restaura en una base temporal y compara conteos. Luego detiene PostgreSQL de este Compose, confirma que la API devuelve 503 para disponibilidad de base y 200 para salud del proceso, recibe la alerta en Mailpit y comprueba la recuperación. Ejecuta el ensayo cuando el laboratorio no esté siendo usado por otra persona.

En Prometheus, consulta `probe_success{job="novabank"}` y `probe_duration_seconds{job="novabank"}`. Las fallas sostenidas durante 15 segundos producen una notificación en Mailpit. Los tiempos de detección, alerta y recuperación observados se guardan en el [informe de evaluación](../docs/evaluacion/README.md). Los contenedores en un único equipo comparten su riesgo de caída física.

Las reglas también alertan si las métricas de API o cAdvisor dejan de llegar, si la memoria del proceso supera 90 % de la referencia de 512 MiB o si quedan menos de 50 MiB en el filesystem. El workflow [Laboratorio Docker](../.github/workflows/laboratorio.yml) valida que CPU, memoria, disco, red y solicitudes HTTP tengan muestras.

## Operación sin planes de pago

Para conservar el APK remoto con su URL actual, una alternativa es mover solo PostgreSQL a Neon Free. El corte requiere una base bajo control del grupo, una copia reciente restaurada y validada, y preservar `ENCRYPTION_KEY` del servicio. Actualiza `DATABASE_URL` en Render solo después de verificar esas condiciones. Render Free mantiene los límites del servicio web y su base gratuita actual vence el 9 de enero de 2027. [Neon](https://neon.com/pricing) · [Render](https://render.com/docs/free).

Correo real, consulta de DNI y almacenamiento autenticado dependen de cuentas de proveedor. Guarda las claves de Brevo o Resend, Decolecta y Cloudinary en Render según la [configuración de la API](../back/README.md#despliegue). El comparador OpenCV se comparte con el backend desplegado. Mailpit es el buzón interno del laboratorio.

## Respaldo y restauración cifrados

Los workflows [Respaldo cifrado PostgreSQL](../.github/workflows/respaldo-postgres.yml) y [Restauración aislada](../.github/workflows/restaurar-postgres.yml) guardan copias cifradas de Neon en artefactos de Actions por tres días y exigen una confirmación explícita para restaurarlas en una base vacía cuyo nombre incluya `restore` o `restaur`. La guía de claves y configuración está en [operación de respaldo](../docs/operacion/respaldo-postgres.md). Los artefactos de Actions son una copia temporal y están sujetos al límite gratuito de almacenamiento; no sustituyen almacenamiento duradero.
