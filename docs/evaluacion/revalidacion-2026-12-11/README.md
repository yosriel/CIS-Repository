# Revalidación de NovaBank CIS · 11 de diciembre de 2026

Se evaluó el despliegue `dep-dcdvgvnlot8c73c6cjs0` del [PR #7](https://github.com/yosriel/CIS-Repository/pull/7) en Render Free, con PostgreSQL en Neon Free y el APK firmado 1.0.2, código de versión 3. La API usa la URL pública de CIS. Las pruebas funcionales usaron la cuenta de demostración o retratos sintéticos. Se verificaron el ingreso desde el APK, la entrega de un OTP por Brevo Free y el comparador en la API pública. La activación definitiva de Cloudinary y la credencial de DNI de Decolecta quedan pendientes para validar el alta completa y el ingreso facial con referencias remotas. Cloudinary reportó un plan Free de 25 créditos mensuales en la cuenta preparada. Decolecta anuncia una cuota gratuita general y exige un acuerdo para el servicio específico de DNI. [Cloudinary Free](https://cloudinary.com/pricing) · [Condiciones de DNI](https://decolecta.com/services/1-api-reniec-dni.html).

## 1. Rendimiento

El generador fue Linux x86_64 con 8 CPU lógicas, Python 3 y solicitudes HTTPS a `GET /health/db`. La ruta verifica conexión real a PostgreSQL. Tras tres solicitudes de calentamiento se ejecutaron 60 solicitudes en cada nivel y luego 120 en el escalón de estrés. Las mediciones incluyen la red entre cliente y servicio. Los objetivos internos fueron ≥99 % de éxito y p95 <1 s hasta 20 clientes concurrentes.

| Clientes | HTTP 200 | p50 | p95 | p99 | Respuestas/s | Resultado |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 1 | 60/60 | 205 ms | 307 ms | 783 ms | 4,41 | Cumple |
| 5 | 60/60 | 185 ms | 501 ms | 553 ms | 21,95 | Cumple |
| 10 | 60/60 | 209 ms | 593 ms | 1.027 ms | 35,17 | Cumple |
| 20 | 60/60 | 200 ms | 456 ms | 511 ms | 76,98 | Cumple |
| 40, estrés | 120/120 | 298 ms | 5.260 ms | 5.261 ms | 22,75 | Excede la referencia de 1 s |

![Latencias y respuestas por segundo](rendimiento.svg)

El ensayo moderado completó 240 de 240 solicitudes y el estrés 120 de 120. Al pasar de 20 a 40 clientes cayó el caudal y creció la cola de latencia. Los datos localizan el límite en este escenario de alta concurrencia. La ventana incluye red, intermediarios, API y base, por lo que hace falta correlacionar latencias y esperas de conexión para atribuirlo a un componente. Conviene repetir el escalón en un entorno aislado con mayor duración y medir rutas autenticadas de lectura y comparación facial por separado. [Datos de carga](carga-caliente.json) · [Datos de estrés](carga-estres.json).

El host generador reportó 3,81 % de CPU ocupada, 1,54 MB recibidos y 0,74 MB enviados durante la carga moderada. La disponibilidad del plan en periodos sin tráfico y la latencia de operaciones bancarias quedan fuera de esos porcentajes. [Límites de Render Free](https://render.com/docs/free).

## 2. Monitoreo y mantenibilidad

Se aplicó el modelo de calidad de producto ISO/IEC 25010:2023 a la capacidad de análisis, modificación y prueba del cambio de proveedor facial. El código común se usa en el proceso local de Render y en Docker. Los modelos se descargan de una revisión fija con verificación SHA-256. El comparador espera en loopback y la API anuncia disponibilidad al cargar los modelos. [Modelo ISO/IEC 25010:2023](https://www.iso.org/standard/78176.html) · [Guía de la API](../../../back/README.md#despliegue).

| Caso de prueba | Antes | Después |
| --- | --- | --- |
| Comparación facial con el perfil público | Con el proveedor anterior sin claves, el servicio devolvía 503 | Retrato sintético coincidente con HTTP 200 en 3,242 s. Imagen sin rostro con HTTP 422 en 1,433 s |
| Consumo bajo el límite del plan | La primera combinación de Node y OpenCV superó 512 MiB al sumar el RSS de los procesos | SFace cuantizado y caché de imágenes limitada. Pico de 428,48 MiB en un cgroup de 512 MiB y 0,15 núcleos. Dos comparaciones simultáneas terminaron en 3,917 s y 4,429 s |
| Compatibilidad | APK 1.0.2 con el contrato de API existente | Firma verificada y acceso a la cuenta desde el mismo APK. 391 pruebas de Android, 99 de API y CI de Docker aprobadas |
| Referencia privada de rostro | Requiere credenciales del almacenamiento | Cloudinary devolvió 401 sin firma y entregó el JPEG con enlace temporal. Se eliminó el retrato sintético tras la prueba |

[Evidencia local de límites](rostro-nativo-limites.json) · [Prueba en API pública](rostro-publico.json) · [CI del PR](https://github.com/yosriel/CIS-Repository/pull/7/checks).

El perfil V8 con `node:inspector` sobre 80 solicitudes locales a `/health` completó 80 HTTP 200 en 37 ms acumulados. Las funciones con más muestras fueron `execute`, `isZlibStream` y `_addHeaderLine`. La muestra describe el endpoint de salud y el costo del proceso HTTP. El ensayo con cgroup cubre el consumo conjunto del procesamiento de imágenes. [Perfil local](perfil-local.json).

## 3. Validación de monitoreo automático

Render generó métricas y registros consultados con su API y su CLI entre las 11:25 y las 13:25 UTC. La ventana incluye la instancia anterior y el arranque de la versión nueva. El endpoint de disponibilidad `/health/db` supervisa la conexión a PostgreSQL. El workflow [API - smoke test](../../../.github/workflows/api-smoke.yml) está configurado para comprobar periódicamente salud, base y autenticación. [Métricas de Render](https://render.com/docs/service-metrics).

| Recurso | Observación medida | Cobertura |
| --- | --- | --- |
| CPU | 34 muestras. Pico de 0,0626 núcleos frente al límite de 0,15 | Telemetría automática de Render |
| Memoria | 37 muestras. Pico de 457,82 MiB sobre 512 MiB | Telemetría automática de Render. Quedaron 54,18 MiB de margen en el pico observado |
| Red | 0,041 y 0,510 MB salientes en los intervalos devueltos | Telemetría automática de Render para egreso. Recepción y latencia por salto requieren medición adicional |
| Disco | 8,41 MiB lógicos en PostgreSQL, consultados por TLS 1.3 con verificación del servidor | Medición puntual de Neon. La consulta de disco de la API en Render devolvió una serie vacía, por lo que falta validar la serie automática de almacenamiento |
| Eventos | 421 entradas seleccionadas. Incluyen arranque del comparador, 419 respuestas de disponibilidad y un 422 facial | Registros automáticos de la aplicación, con ruta, estado y tiempo de respuesta. La evidencia incluye una muestra y los conteos completos |

![CPU, memoria, egreso y tamaño lógico de PostgreSQL](monitoreo.svg)

En Docker, Prometheus y Blackbox detectaron la caída de PostgreSQL. Alertmanager envió la alerta al Mailpit local en 28,333 s y registró la resolución. La prueba de correo público con Brevo devolvió HTTP 204 y registró `delivered` a las 08:02:39 Lima, con recepción confirmada. El panel mostró el plan Free de 300 envíos diarios. [Exportación de recursos y eventos](render-metricas.json) · [Alerta reproducida](continuidad-docker.json).

## 4. Disponibilidad y recuperación

Se usaron PostgreSQL 16 en Docker, PostgreSQL 18.7 para la réplica aislada y una copia lógica de la base pública en Neon. Las fallas deliberadas se ejecutaron en el laboratorio. El destino de recuperación de Neon se mantuvo aislado del servicio publicado.

| Escenario | Herramientas y configuración | Resultado |
| --- | --- | --- |
| Pérdida del PostgreSQL de Docker | Docker Compose, Blackbox, Prometheus y Alertmanager | La API siguió viva y reportó disponibilidad degradada en 0,012 s. Alerta al buzón en 28,333 s y recuperación HTTP 200 en 0,681 s desde el reinicio |
| Fallo del nodo PostgreSQL primario | Réplica física, promoción manual y reconexión de la API | Señal de falla en 0,108 s. RTO observado de 0,582 s. Se conservaron los dos marcadores previos y se verificó una escritura tras la promoción |
| Recuperación de copia anterior | `pg_dump -Fc` y `pg_restore` locales | La API quedó lista en 0,430 s. La copia tenía 0,794 s de antigüedad al fallar y faltó el marcador creado después de la copia |
| Restauración de la base pública de Neon | Lectura por TLS, copia lógica y PostgreSQL local nuevo | Descarga en 22,017 s, restauración y arranque en 1,894 s desde el inicio del destino. Se cotejaron 22 migraciones, dos cuentas, dos usuarios, un movimiento y cinco proveedores. Inicio de sesión y consulta de cuenta aprobados |

[Continuidad de Docker](continuidad-docker.json) · [Promoción y restauración de PostgreSQL](continuidad-postgres.json) · [Restauración desde Neon](recuperacion-neon.json).

La restauración desde Neon muestra recuperación de una copia consistente en el destino de ensayo. El RPO operativo depende de la frecuencia y retención de las copias. El RTO de una interrupción pública depende también del aprovisionamiento y la reconexión. El servicio gratuito actual usa una instancia Web y el failover de base se ensayó en local. Queda pendiente medir conmutación automática entre instancias y acordar umbrales sostenidos de recuperación.

## Reproducción

- Rendimiento. Ejecutar [la prueba escalonada](../prueba_escalonada.py) contra el endpoint autorizado. Para repetir el estrés usar su función `hit` con 40 trabajadores y 120 solicitudes. El gráfico se regenera con `python graficar.py` y Matplotlib 3.11.
- Perfil. Compilar la API con `npm run build` y usar [el perfilador V8](../perfilar_local.cjs) con variables de un entorno aislado.
- Continuidad. Seguir [la puesta en marcha de Docker](../../../laboratorio/README.md) y ejecutar `python3 laboratorio/verificar_continuidad.py`. El [ensayo de promoción](../continuidad_postgres.py) requiere `initdb`, `pg_basebackup`, `pg_dump`, `pg_restore`, Prisma y Node.js.

## Verificación posterior de correo y almacenamiento facial

Cloudinary Free quedó conectado a Render en el despliegue `dep-dce2kprncjis73aat8u0`. La prueba HTTPS usó un retrato y una cuenta ficticios, con el correo controlado autorizado por su titular. La API respondió 204 al envío y la verificación del OTP, 201 al registro y 200 al ingreso facial y la consulta de cuenta. Brevo confirmó la entrega del estado de cuenta con un archivo adjunto. Se retiraron la cuenta y las referencias generadas para la prueba. [Evidencia de la integración](integracion-cloudinary-brevo.json).

Para habilitar Decolecta, el APK 1.0.3 conserva la captura local del documento. El backend restringe la consulta del proveedor al registro con OTP válido y compara los nombres ingresados. La consulta directa queda disponible para documentos ficticios en Docker. Este cambio elimina el envío de datos del documento a los registros del APK.

## Activación de Decolecta y captura de DNIe

La configuración de Decolecta quedó activa en Render con `dep-dce3iq8473hc73b45n5g`. La consulta pública directa de DNI devolvió 404 y un intento de alta con OTP inválido devolvió 400. El APK firmado 1.0.3 se instaló en un teléfono Android 11. La verificación breve de disponibilidad tras la activación completó 20 de 20 solicitudes, con p95 de 270,6 ms. [Resultados](activacion-decolecta.json).

La prueba en teléfono detectó que el DNIe avanzaba después del frente y se quedaba en el reverso. La versión 1.0.4 incorpora **Leer reverso** para leer la MRZ en el dispositivo y cotejar su número con el del frente. Los casos controlados cubrieron una lectura coincidente, un documento distinto y dígitos de control inválidos. La confirmación con el DNIe físico queda a cargo del titular. [Instrucciones de captura](../../../front/README.md) · [Versión 3.0 según Reniec](https://identidad.reniec.gob.pe/es/tramites-y-servicios1).
