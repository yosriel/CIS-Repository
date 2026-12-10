# Evaluación de rendimiento, monitoreo y continuidad

**Proyecto:** NovaBank en CIS Repository  
**Fecha:** 10-12-2026 (America/Lima)  
**Entorno:** API `https://novabank-cis-api-zilo.onrender.com`, PostgreSQL Free de Render, APK Android 1.0.1 de demostración. La base contiene únicamente datos ficticios.  
**Alcance:** evaluación exploratoria, no certificación ni SLA contractual. Render no expone en este expediente métricas de CPU, memoria, disco o red del servicio; no se sustituyen por métricas de la máquina que ejecutó las peticiones.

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

La carga caliente completó 360/360 respuestas 200. Con 5–20 clientes hubo requests aislados cercanos a 5,5 s aunque el p95 se mantuvo por debajo de un segundo, lo que indica una cola de latencia larga. Con 40 clientes, el p95 subió a 4,77 s y RPS se estabilizó en 18,71. El ensayo inicial separado en [`carga-render.json`](carga-render.json) observó 29/30 respuestas 200 y un timeout inicial de 46,9 s; se conserva como evidencia del arranque en frío, no se mezcla con el calentamiento. Resultados calientes reproducibles y métricas del generador están en [`carga-caliente.json`](carga-caliente.json); estrés en [`carga-estres.json`](carga-estres.json). La prueba fue exploratoria, breve y sobre el health check, no caracteriza transferencias, login sostenido ni el límite máximo de usuarios.

El generador corrió en Linux x86_64 con 8 CPU lógicas. Durante la prueba caliente, el host del generador informó CPU busy 4,21%, memoria disponible de 6,17 GB antes y 6,14 GB después, 1,79 MB RX y 0,80 MB TX. Disco raíz disponible: 87,23 GB. **Son métricas del generador, no del contenedor Render.** No están disponibles en esta sesión gráficas de recursos del servicio cloud.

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

El monitoreo automático disponible es health check de Render en `/health/db` y CI de GitHub Actions para cambios. Logs disponibles en el panel no se adjuntan: esta sesión no obtuvo acceso persistente a métricas y capturas del dashboard. No se perfiló CPU por función (flamegraph/heap); la microprueba HTTP no sustituye profiling de Node. Por ello el monitoreo cumple detección básica de disponibilidad, pero no acredita observabilidad de recursos ni mantenimiento continuo completo.

## 3. Validación de monitoreo automático

| Recurso/evidencia | Estado | Evidencia o brecha |
|---|---|---|
| Disponibilidad / PostgreSQL | Validado | `GET /health/db` HTTP 200 y `{"status":"ok","db":"connected"}`; datos agregados en `carga-render.json` |
| CPU del servicio | No verificable aquí | Requiere gráfica de instancia del panel Render o integración de métricas |
| Memoria del servicio | No verificable aquí | Requiere panel Render |
| Disco de PostgreSQL | No verificable aquí | Requiere panel Render; DB Free tiene límite de plan |
| Red/egress | No verificable aquí | Requiere panel Render |
| Eventos y errores de aplicación | Parcial | Respuestas HTTP y health check capturados; falta export de logs/eventos del panel |
| Alerta automática ante caída | No acreditada | Health check existe; no se verificó canal ni recepción de alertas |

No se adjuntan capturas fabricadas. Para cerrar esta sección hacen falta capturas del panel Render en Metrics y Logs durante una ventana con hora UTC, servicio y DB visibles.

## 4. Alta disponibilidad y recuperación de desastres

**Entorno/configuración:** servicio web y PostgreSQL Free, una instancia de demostración. En el plan Free no hay garantía de alta disponibilidad; la base gratuita no ofrece backups administrados/PITR y expira. Render documenta que los servicios web Free se suspenden tras 15 minutos sin tráfico y el primer arranque puede tardar cerca de un minuto; las bases Free pueden reiniciarse y no tienen backups. [Limitaciones Free](https://render.com/docs/free), [backups PostgreSQL](https://render.com/docs/postgresql-backups), [HA PostgreSQL](https://render.com/docs/postgresql-high-availability).

| Escenario | Ejecución/evidencia | Resultado |
|---|---|---|
| Pérdida simulada de PostgreSQL (local) | API local configurada contra `127.0.0.1:1`, sin iniciar base | Liveness `/health` siguió en 200; readiness `/health/db` informó 500 en 39 ms. Detecta fallo de DB, no recupera datos |
| Reinicio de proceso API (aislado) | Se envió SIGTERM y se reinició Node local, sin tocar Render | Caída detectada; health volvió a HTTP 200 en 0,31 s. Evidencia en [`recuperacion-local.json`](recuperacion-local.json). No representa HA del proveedor |
| Fallo de instancia/failover de API en Render | No se detuvo deliberadamente el servicio público | Pendiente, no se interrumpió la demo |
| Caída/failover de PostgreSQL | No se apagó ni desconectó la DB desplegada | No hay standby HA acreditado en la configuración Free |
| Restauración de backup / RPO-RTO | No ejecutable con evidencia actual | No hay backup administrado/PITR en PostgreSQL Free; RPO y RTO no demostrados |
| Recuperación de app | Redeploy automático por CI/health check configurado | Configuración comprobada, recuperación ante fallo no inyectada |

**Conclusión de continuidad:** el proceso local recuperó salud en 0,31 s tras reinicio manual. En cloud hay disponibilidad básica mientras el servicio está despierto y la DB responde, pero no se puede afirmar alta disponibilidad ni recuperación ante desastres. Los objetivos RPO/RTO no están definidos y no se han medido. Para cumplir el objetivo: pasar a planes con DB persistente y backups, activar HA/standby donde corresponda, automatizar `pg_dump` cifrado fuera de Render, probar restauración aislada, fijar RPO/RTO y medir failover en staging antes de producción.

## Estado final y acciones

- **Rendimiento en caliente:** 360/360 respuestas correctas hasta 20 usuarios; p95 <1 s. El estrés acotado a 40 usuarios alcanzó 4,77 s p95 y no cumple el objetivo propuesto.
- **Mantenibilidad:** cambio pequeño y parametrizado, verificado por CI y flujo funcional; alineación evaluada contra ISO/IEC 25010:2023, sin presentarla como certificación.
- **Rendimiento en frío:** degradación visible; el primer request agotó timeout.
- **Mantenimiento:** el ajuste geográfico fue pequeño, documentado y verificado en CI y en la cuenta ficticia.
- **Monitoreo:** salud API/DB automática confirmada. Faltan métricas cloud de CPU, RAM, disco, red, capturas y alerta de extremo a extremo.
- **Alta disponibilidad/DR:** no cumple evidencia de HA ni recuperación restaurable en el plan gratuito.
- **Prioridades:** habilitar métricas y alertas; establecer SLO/RPO/RTO; retirar el arranque en frío con plan adecuado; backups externos y ensayo de restauración; prueba de estrés y failover en staging con datos sintéticos.

Referencia del modelo de calidad: [ISO/IEC 25010:2023](https://www.iso.org/standard/78176.html).
