# CIS Repository

Este repositorio contiene [la aplicación Android](front/README.md) en `front/` y [la API de NovaBank](back/README.md) en `back/`. Los requisitos, los comandos locales y los ejemplos de configuración están en cada aplicación.

## Despliegue de NovaBank

1. Conecta `yosriel/CIS-Repository` a Render y crea un Blueprint desde `main`. Render usa `back/` para compilar y ejecutar el servicio `novabank-cis-api`.
2. Configura `DATABASE_URL` en Render con una base PostgreSQL de CIS y TLS. Para habilitar correo y verificación de identidad, configura los proveedores indicados en [la guía de la API](back/README.md#despliegue).
3. Verifica la URL HTTPS del nuevo servicio con el workflow **API - smoke test**. Después úsala como `EXPO_PUBLIC_API_URL` para compilar el APK de `front/` siguiendo [la guía de Android](front/README.md#verificación-y-compilación).

El plan Free del Blueprint sirve para validar la integración. Para una publicación permanente, configura los recursos y el acceso a proveedores antes de distribuir el APK. NovaBank utiliza un catálogo y un saldo de demostración.

La demo publicada ejecuta la API en Render Free y guarda sus datos en Neon Free. El APK conserva la misma URL HTTPS. Para recuperar la instalación, usa una copia cifrada de PostgreSQL y conserva la clave de datos `ENCRYPTION_KEY` del servicio. El [informe de evaluación](docs/evaluacion/README.md) registra la verificación del cambio de base.

## Evaluación técnica

La [evaluación de rendimiento, monitoreo, perfilamiento y recuperación](docs/evaluacion/README.md) incluye resultados, gráfico SVG, datos brutos y scripts reproducibles.

El laboratorio incorpora métricas protegidas de la API, cAdvisor/Prometheus/Alertmanager y recolección automática de CPU, memoria, filesystem, red y solicitudes. Para habilitar copias de PostgreSQL cifradas y restauración manual aislada, sigue la [guía de respaldo](docs/operacion/respaldo-postgres.md).

## Laboratorio con Docker

La [guía del laboratorio](laboratorio/README.md) permite iniciar NovaBank con PostgreSQL, Mailpit, comparación facial local y monitoreo en el mismo equipo. Incluye pruebas de registro, pago de demostración, restauración y alertas.
