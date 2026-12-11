# Respaldo cifrado y restauración aislada de PostgreSQL

NovaBank incluye un workflow programado de respaldo cada 12 horas y uno de restauración manual. Las copias de Neon se cifran en el runner antes de guardarse como artefactos de GitHub Actions. Cada artefacto vence a los tres días; el límite por copia es 50 MiB para reservar espacio del cupo gratuito de Actions. Esta retención sirve para recuperación reciente y no equivale a archivo duradero ni garantiza un RPO contractual. [Límites de Actions](https://docs.github.com/en/actions/reference/limits).

## Configuración inicial

1. Genera una identidad age en un equipo confiable. Conserva la clave privada fuera del repositorio y en una ubicación de recuperación segura:

   ```bash
   install -d -m 700 "$HOME/.config/novabank"
   age-keygen -o "$HOME/.config/novabank/respaldo.agekey"
   age-keygen -y "$HOME/.config/novabank/respaldo.agekey"
   ```

2. En Settings → Secrets and variables → Actions del repositorio, guarda:

   - **Variable `BACKUP_AGE_RECIPIENT`:** la línea `age1...` que imprime `age-keygen -y`.
   - **Secreto `BACKUP_AGE_IDENTITY`:** el contenido completo del archivo `respaldo.agekey`.
   - **Secreto `NEON_DATABASE_URL`:** conexión TLS a Neon con rol dedicado de solo lectura para `pg_dump`.
   - **Secreto `RESTORE_TARGET_DATABASE_URL`:** conexión a una base vacía y aislada. El nombre debe incluir `restore` o `restaur`, por ejemplo `novabank_restore`.

3. Mantén una copia segura de la identidad privada age. Si se pierde, no se pueden descifrar los artefactos ya creados.

Los workflows se activan cuando estos archivos llegan a la rama predeterminada. El respaldo se ejecuta cada 12 horas y también se puede iniciar con **Run workflow**. Si falta configuración, el respaldo falla sin mostrar la URL ni generar una copia sin cifrar. Cada artefacto está limitado a 50 MiB; con seis copias en tres días, reserva como máximo 300 MiB de los 500 MiB incluidos en GitHub Free.

## Monitoreo en Render

El workflow horario **API - smoke test** combina las métricas protegidas del proceso con el API de métricas de Render. En Actions configura el secreto `RENDER_API_KEY` con una clave de solo lectura sobre el servicio y la variable `RENDER_SERVICE_ID` con el ID `srv-...`. El secreto `MONITORING_TOKEN` se copia desde la configuración de Render. El resumen de Actions recoge CPU, memoria y su límite, disco persistente si existe, tráfico saliente y solicitudes HTTP por estado. La API también informa el filesystem de ejecución y los eventos HTTP del proceso. Las muestras JSON se conservan como artefacto descargable durante siete días. Si estas credenciales no están configuradas, la ejecución lo indica y los muestreos nativos quedan pendientes.

Render entrega ancho de banda saliente por intervalos; el laboratorio local usa cAdvisor para red recibida y enviada por contenedor. El disco del servicio en Render solo se informa como métrica persistente cuando el servicio tiene un disco adjunto. No se guarda una API key en el repositorio ni en la aplicación.

## Restauración

1. Crea una rama/base de ensayo vacía, separada de la base utilizada por la app. Guarda su conexión como `RESTORE_TARGET_DATABASE_URL`.
2. En Actions, elige una ejecución exitosa de **Respaldo cifrado PostgreSQL** y copia su `run_id`.
3. Ejecuta **Restauración aislada PostgreSQL** con ese ID y el valor `RESTORE_TO_EMPTY_ISOLATED_DATABASE`.
4. El workflow comprueba que el destino no tenga tablas o vistas de aplicación; si no está vacío, cancela. Luego descifra por tubería, restaura en una sola transacción sin borrar objetos y comprueba que exista al menos una migración completada de Prisma.
5. Revisa la base restaurada y ejecuta los chequeos de la app contra esa base de ensayo antes de considerar un cambio de conexión.

La restauración nunca apunta automáticamente a Render o a la base primaria. No cambies `DATABASE_URL` como parte de este workflow. Para hacerlo localmente, usa `scripts/respaldo_postgres_cifrado.sh` y `scripts/restaurar_postgres_aislado.sh`; la segunda utilidad exige confirmación y que el nombre de la base destino contenga `restore` o `restaur`.

## Alcance del plan gratuito

El cron de GitHub Actions depende de que el servicio ejecute el workflow y el destino Neon siga accesible. Los artefactos tienen una ventana corta de tres días y un tope de almacenamiento compartido del plan gratuito. Si una ejecución programada falla o el respaldo supera 50 MiB, GitHub marca la ejecución fallida y no reemplaza la copia anterior. Neon Free aporta hasta seis horas de historial instantáneo de cambios; el workflow añade copias lógicas cifradas recientes. Ninguno de estos límites ofrece HA administrada ni una garantía de recuperación de producción. [Historial Free de Neon](https://neon.com/docs/postgres/backup-restore/history-window) · [Límites de Actions](https://docs.github.com/en/actions/reference/limits).
