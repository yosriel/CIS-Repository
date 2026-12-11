# Evaluación de rendimiento, monitoreo y continuidad

[Revalidación del 11 de diciembre de 2026](revalidacion-2026-12-11/README.md) con Neon Free, OpenCV, OTP real y APK firmado 1.0.2.

**Proyecto:** NovaBank en CIS Repository  
**Fecha:** 10-12-2026 (America/Lima)  
**Entorno:** API `https://novabank-cis-api-zilo.onrender.com`, PostgreSQL Free de Render, APK Android 1.0.1 de demostración. La base contiene únicamente datos ficticios.  
**Alcance:** evaluación exploratoria, no certificación ni SLA contractual. La evaluación incluye una ventana de monitoreo autenticado en Render y ensayos reproducibles de recuperación en un laboratorio aislado.

## 1. Rendimiento

### Entorno, herramientas y métricas

La primera ronda HTTPS desde Linux x86_64 usó Python 3, `urllib`, `ThreadPoolExecutor` y `time.perf_counter`, con 30 solicitudes secuenciales y 30 solicitudes en cada uno de los escalones 5 y 10. El resultado bruto está en [`carga-render.json`](carga-render.json). La repetición caliente separada y el escalón de estrés se detallan abajo.

Criterios internos de referencia, no SLA contractual: disponibilidad ≥99% en carga caliente y p95 <1 s hasta 20 clientes concurrentes. Se calentó el servicio con tres solicitudes y se ejecutaron 60 solicitudes en cada nivel 1, 5, 10 y 20. Luego se hizo una prueba de estrés acotada de 120 requests a 40 clientes. No se enviaron mutaciones ni operaciones financieras.

| Concurrencia caliente | Respuestas 200 | p50 | p95 | p99 | Máxima | RPS | Evaluación |
|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | 60/60 | 410 ms | 717 ms | 795 ms | 795 ms | 2,28 | Cumple |
| 5 | 60/60 | 393 ms | 615 ms | 5.526 ms | 5.526 ms | 5,80 | p95 cumple, cola larga elevada |
| 10 | 60/60 | 366 ms | 720 ms | 5.424 ms | 5.424 ms | 9,77 | p95 cumple, cola larga elevada |
| 20 | 60/60 | 556 ms | 655 ms | 5.383 ms | 5.383 ms | 10,10 | p95 cumple, cola larga elevada |
| 40 (estrés acotado) | 120/120 | 794 ms | 4.770 ms | 4.866 ms | 4.873 ms | 18,71 | No cumple latencia p95 de 1 s |

**Gráfico de p95 (ms; objetivo hasta 20 usuarios = 1.000 ms):**

![Latencia p95 por nivel de concurrencia](rendimiento.svg)

La carga escalonada completó 240/240 respuestas 200 hasta 20 clientes. La prueba de estrés agregó 120/120 respuestas 200 a 40 clientes. Con 5–20 clientes hubo requests aislados cercanos a 5,5 s aunque el p95 se mantuvo por debajo de un segundo, lo que indica una cola de latencia larga. Con 40 clientes, el p95 subió a 4,77 s y RPS se estabilizó en 18,71. El ensayo inicial separado en [`carga-render.json`](carga-render.json) observó 29/30 respuestas 200 y un timeout inicial de 46,9 s; se conserva como evidencia del arranque en frío, no se mezcla con el calentamiento. Resultados calientes reproducibles y métricas del generador están en [`carga-caliente.json`](carga-caliente.json); estrés en [`carga-estres.json`](carga-estres.json). La prueba fue exploratoria, breve y sobre el health check, no caracteriza transferencias, login sostenido ni el límite máximo de usuarios.

El generador corrió en Linux x86_64 con 8 CPU lógicas. Durante la prueba caliente, el host del generador informó CPU busy 4,21%, memoria disponible de 6,17 GB antes y 6,14 GB después, 1,79 MB RX y 0,80 MB TX. Disco raíz disponible: 87,23 GB. **Son métricas del generador, no del contenedor Render.** Las series de Render se documentan en la sección de monitoreo.

### Perfilamiento

Se activó el profiler CPU de V8 sobre la API local aislada y se procesaron 80 `GET /health` sin acceso a PostgreSQL. Las 80 respuestas fueron 200 en 39 ms acumulados. El muestreo fue corto: las muestras más frecuentes fueron GC (4), `addRequest` de Node HTTP (3) y `_addHeaderLine` (2); no basta para afirmar un cuello de botella de negocio. Artefactos: [`perfil-local.json`](perfil-local.json) y [`perfil-local.cpuprofile`](perfil-local.cpuprofile), que se puede abrir en Chrome DevTools. No representa la CPU de Render.


## 2. Monitoreo y mantenimiento (ISO/IEC 25010)

Se evalúan mantenibilidad, analizabilidad, modificabilidad y capacidad de prueba según el modelo de calidad de producto de ISO/IEC 25010:2023 mediante evidencia del cambio `TRUST_PROXY_HOPS=2` en [`render.yaml`](../../render.yaml) y su explicación en [`back/README.md`](../../back/README.md). El ajuste corrigió la interpretación de IP detrás de Cloudflare y el balanceador Render sin debilitar el bloqueo geográfico.

| Caso | Antes | Después |
|---|---|---|
| Salud API/DB | `/health/db` respondió 200 en verificación previa | 200, base conectada |
| Pago ficticio | HTTP 403: geolocalización ausente detrás del proxy | País reconocido; HTTP 403 cuando la preferencia geográfica original bloqueaba la IP del runner; al habilitar temporalmente `geoIntl` solo en la cuenta ficticia, el pago de demo devolvió 200 |
| Estado seguro | Preferencia intacta | Preferencia original restaurada; recibo y débito solo de demostración |
| CI del cambio | — | CI del PR #2 correcto; typecheck, build y 88 pruebas unitarias/ruta pasaron; 8 pruebas DB quedaron omitidas localmente |

El monitoreo automático disponible es health check de Render en `/health/db` y CI de GitHub Actions para cambios. La sección de monitoreo incluye las series de Render y los eventos de la aplicación. El perfil V8 es local y describe el costo del endpoint de salud en ese entorno.

## 3. Validación de monitoreo automático

La [API de métricas de Render](https://render.com/docs/service-metrics) devolvió muestras de las 21:53 a las 23:53 UTC, aproximadamente. Se exportaron además 20 eventos de la aplicación para `GET /health/db` desde Render CLI, limitados a fecha, ruta, estado y latencia. La evidencia completa está en [render-metricas.json](render-metricas.json). El gráfico proviene de la exportación del proveedor.

![CPU, memoria, disco y tráfico saliente de Render](render-metricas.svg)

| Recurso | Máximo observado | Interpretación |
|---|---:|---|
| CPU de la API | 0,070 de 0,15 núcleos | Aproximadamente 46% del límite en los puntos disponibles |
| Memoria de la API | 289 de 512 MiB | Aproximadamente 56% del límite |
| Disco de PostgreSQL | 47,6 de 973,4 MiB | Aproximadamente 4,9% de la capacidad |
| Tráfico saliente de la API | 0,512 MB en la mayor de dos muestras | Tráfico agregado del proveedor, con resolución insuficiente para atribuir un pico |
| Conexiones PostgreSQL | 2 conexiones | Valor máximo de 99 muestras |
| Eventos HTTP | 20 entradas | Logs de aplicación de Render con código HTTP y tiempo medido por el servidor |

La ventana incluye varias instancias observadas a lo largo del tiempo y muestras discontinuas. Con esta resolución no se puede atribuir el p95 elevado a saturación de CPU, memoria o red. El monitor externo en GitHub Actions se ejecuta una vez por hora y a demanda. Comprueba salud, acceso a PostgreSQL y denegación de la ruta autenticada. Registra fallos en Actions. La entrega a un canal de alertas aún requiere validación.

## 4. Alta disponibilidad y recuperación de desastres

**Entorno/configuración:** servicio web y PostgreSQL Free, una instancia de demostración. En el plan Free no hay garantía de alta disponibilidad; la base gratuita no ofrece backups administrados/PITR y expira. Render documenta que los servicios web Free se suspenden tras 15 minutos sin tráfico y el primer arranque puede tardar cerca de un minuto; las bases Free pueden reiniciarse y no tienen backups. [Limitaciones Free](https://render.com/docs/free), [backups PostgreSQL](https://render.com/docs/postgresql-backups), [HA PostgreSQL](https://render.com/docs/postgresql-high-availability).

| Escenario | Ejecución/evidencia | Resultado |
|---|---|---|
| Pérdida simulada de PostgreSQL (local) | API local configurada contra `127.0.0.1:1`, sin iniciar base | Liveness `/health` siguió en 200; readiness `/health/db` informó 500 en 39 ms. Detecta fallo de DB, no recupera datos |
| Reinicio de proceso API (aislado) | Se envió SIGTERM y se reinició Node local, sin tocar Render | Caída detectada; health volvió a HTTP 200 en 0,31 s. Evidencia en [`recuperacion-local.json`](recuperacion-local.json). No representa HA del proveedor |
| Fallo de instancia/failover de API en Render | No se detuvo deliberadamente el servicio público | Pendiente, no se interrumpió la demo |
| Promoción de réplica PostgreSQL en laboratorio | Primario y réplica física local con las 22 migraciones de NovaBank | Se detectó la caída en 0,106 s y se recuperó la API en 0,583 s tras promover la réplica y redirigir la conexión. Se conservaron ambos marcadores y se pudo escribir uno nuevo |
| Restauración lógica en laboratorio | `pg_dump` y `pg_restore` en una base separada, con comprobación de migraciones y health check | API disponible en 0,442 s. El marcador posterior al respaldo quedó fuera, como se esperaba. El punto de copia tenía 0,602 s al momento del fallo simulado |
| Restauración de la copia de Render | Copia lógica de PostgreSQL 16, cifrada con AES-256. Restauración en una instancia local PostgreSQL 18 | En 1,967 s, la API reportó acceso a la base. Inicio de sesión y consulta de cuenta devolvieron 200. Se verificaron 22 migraciones, 2 cuentas y 5 proveedores. [Evidencia](respaldo-render.json) |
| Recuperación de app | Redeploy automático por CI/health check configurado | Configuración comprobada, recuperación ante fallo no inyectada |

**Conclusión de continuidad:** el proceso local recuperó salud en 0,31 s tras reinicio manual. En cloud hay disponibilidad básica mientras el servicio está despierto y la DB responde, pero no se puede afirmar alta disponibilidad ni recuperación ante desastres. Los tiempos del laboratorio miden un conjunto pequeño de datos dentro del mismo equipo. El RTO y RPO en Render requieren un ensayo en un entorno representativo. Para cumplir el objetivo: pasar a planes con DB persistente y backups, activar HA/standby donde corresponda, automatizar `pg_dump` cifrado fuera de Render, probar restauración aislada, fijar RPO/RTO y medir failover en staging antes de producción.

## Estado final y acciones

- **Rendimiento en caliente:** 240/240 respuestas correctas hasta 20 clientes con p95 <1 s. El estrés acotado a 40 usuarios alcanzó 4,77 s p95 y no cumple el objetivo propuesto.
- **Mantenibilidad:** cambio pequeño y parametrizado, verificado por CI y flujo funcional; alineación evaluada contra ISO/IEC 25010:2023, sin presentarla como certificación.
- **Rendimiento en frío:** degradación visible; el primer request agotó timeout.
- **Mantenimiento:** el ajuste geográfico fue pequeño, documentado y verificado en CI y en la cuenta ficticia.
- **Monitoreo:** salud API/DB, datos de recursos y logs del proveedor verificados. Queda verificar la entrega de alertas a un canal de guardia.
- **Alta disponibilidad y recuperación:** promoción y restauración verificadas en PostgreSQL local. El plan Free sigue operando con una sola base y sin failover administrado.
- **Prioridades:** habilitar métricas y alertas; establecer SLO/RPO/RTO; retirar el arranque en frío con plan adecuado; backups externos y ensayo de restauración; prueba de estrés y failover en staging con datos sintéticos.

Referencia del modelo de calidad: [ISO/IEC 25010:2023](https://www.iso.org/standard/78176.html).

## Reproducción de continuidad

Con la API compilada, Node.js 24 y las herramientas de servidor y cliente PostgreSQL en el PATH, ejecuta `python3 docs/evaluacion/continuidad_postgres.py`. Usa puertos locales dinámicos, datos sintéticos, una contraseña temporal y un directorio descartable. Se puede indicar el directorio de binarios con `PG_BIN`. La evidencia estructurada del ensayo se conserva en [continuidad-postgres.json](continuidad-postgres.json).

La copia de Render se conserva cifrada fuera del repositorio, con el material de recuperación separado. La restauración usó la clave de cifrado de NovaBank conservada dentro del respaldo cifrado. La lista de acceso externo de PostgreSQL volvió a quedar vacía. El procedimiento de restauración permite verificar un destino aislado antes de cambiar la conexión de la API. Para operar con un RPO definido hace falta programar copias periódicas y conservar al menos una copia en almacenamiento independiente de este equipo. [Guía de respaldos de Render](https://render.com/docs/postgresql-backups), [documentación de pg_restore](https://www.postgresql.org/docs/16/app-pgrestore.html).

## Laboratorio Docker y prueba de alerta

Se ejecutó el [laboratorio local](../../laboratorio/README.md) con la API, PostgreSQL, Mailpit, OpenCV, Prometheus, Blackbox Exporter y Alertmanager. Se comprobó registro con OTP, rechazo de acceso sin sesión y de OTP incorrecto, pago de un recibo ficticio, estado de cuenta en PDF, recuperación de contraseña y acceso facial con una referencia cifrada. El retrato es sintético.

El [resultado del ensayo](continuidad-docker.json) registró una detección de 503 en 0,222 s tras detener PostgreSQL. Mailpit recibió la alerta en 23,938 s y la API recuperó disponibilidad en 0,719 s desde el reinicio. También llegó la notificación de resolución. Se restauró una copia en una base separada y se comprobaron las 22 migraciones, las cuentas de prueba vigentes al momento de la copia y los cinco proveedores. Esta prueba se realizó en un solo equipo.

## Cambio de base pública a Neon Free

El 11 de diciembre de 2026 se restauró una copia de ensayo en Neon y se validaron el arranque de Prisma, la salud de la API y las consultas autenticadas. Antes del corte, PostgreSQL de Render quedó temporalmente en solo lectura. La copia final conservó las 22 migraciones, dos cuentas, cinco proveedores, un movimiento y el saldo agregado. Se comprobaron la conexión TLS y un inicio de sesión registrado en Neon después del despliegue. También se verificaron cuenta, catálogo, gastos y cierre de sesión.

La ventana desde el bloqueo de escrituras hasta confirmar el despliegue en Render duró 134,24 s. El valor mide este cambio planificado. La URL pública se mantuvo y la base anterior quedó disponible para recuperación con el acceso externo cerrado.
