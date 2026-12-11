# NovaBank API

API de demostración para la aplicación móvil de NovaBank. Usa Express 4, TypeScript 5.9, Prisma 7.10 y PostgreSQL. La configuración fija las dependencias efectivas en `package-lock.json`. Prisma genera el cliente en `src/generado/prisma` durante la instalación y la compilación. La API se conecta con el adaptador PostgreSQL de Prisma. Requiere Node.js 24.11 o posterior. La CI usa Node.js 24 y PostgreSQL 16.

## Desarrollo local

Crea una base PostgreSQL de desarrollo y una base separada para pruebas. Configura las variables de `.env` con los nombres y ejemplos de `.env.example`.

```bash
cp .env.example .env
npm ci
npm run prisma:migrate
npm run prisma:seed
npm run dev
```

`npm run prisma:seed` agrega proveedores ficticios para desarrollo, con suministro `10000001`. El catálogo de cable tiene un suministro al día. Los importes se debitan del saldo de demostración. El retiro sin tarjeta reserva saldo y lo libera al cancelar o vencer. Para cobrar a proveedores o liquidar retiros reales se necesita la integración con sus redes.

La API escucha en `http://localhost:3000`. `GET /health` indica que está activa y `GET /health/db` comprueba la conexión a PostgreSQL.

### Métricas protegidas

`GET /internal/metrics` publica en formato Prometheus el uso de CPU y memoria del proceso, el espacio total y disponible del filesystem de la aplicación, y contadores e histogramas de solicitudes HTTP por plantilla de ruta, método y estado. No incluye DNI, correo, identificadores ni query strings. La ruta permanece oculta con HTTP 404 hasta configurar `MONITORING_TOKEN` con al menos 32 caracteres; el cliente debe enviar `Authorization: Bearer <token>`. Las métricas se reinician con el proceso. Render conserva además sus métricas de servicio y registros de aplicación.

El Blueprint crea `MONITORING_TOKEN` como variable secreta. Para el monitor horario de GitHub Actions, copia su valor al secreto de Actions con el mismo nombre. El workflow toma dos muestras con 15 segundos de diferencia y agrega CPU, RAM, filesystem y contadores HTTP al resumen de ejecución. Para las métricas nativas de CPU, memoria, ancho de banda saliente y solicitudes HTTP de Render, configura además un API key con permiso de lectura en `RENDER_API_KEY` y el identificador `srv-...` del servicio en la variable `RENDER_SERVICE_ID`. El workflow informa si estos datos aún no están configurados. No registres los tokens en Git ni en los logs.

## Flujos de Proyecto Scrum

Todos estos endpoints requieren `Authorization: Bearer <accessToken>`.

| Incidencias | Contrato |
|---|---|
| #7–#9 | `POST /api/profile/otp/request` emite el código. `POST /api/profile/email`, `/phone` y `/password` aceptan el nuevo dato y `otpCode`. Un cambio de contraseña requiere también `currentPassword` y revoca las sesiones de renovación. |
| #10 | `GET /api/payees` lista los contactos. `POST /api/payees` crea. `PUT /api/payees/:id` edita. `DELETE /api/payees/:id` elimina. El cuerpo de alta o edición incluye `name`, `bank` y `accountNumber`. |
| #16–#19 | `GET /api/bills/catalog?q=texto` busca proveedores activos. `POST /api/bills/affiliate` recibe `billerKey` y `supplyNumber` y devuelve el recibo afiliado. `GET /api/bills` lista los recibos. `POST /api/bills/:id/pay`, `/suspend` y `/resume` cobran, suspenden y reactivan. Un reintento de pago del mismo recibo devuelve su estado vigente. |
| #20–#25 | `GET /api/security/limits` consulta los valores y `PUT` guarda `limitOnline`, `limitAtm`, `geoPeru` y `geoIntl`. Los topes en soles se evalúan en una ventana de 24 horas. Pagos QR, servicios y transferencias comparten el tope en línea. `POST /api/withdrawals` reserva saldo de cajero con el campo `amount`. El país se aproxima a partir de la IP verificada por el servidor. |
| #26–#27 | `GET /api/transactions?period=7d\|30d\|90d\|all&limit=50&cursor=ID` devuelve `items` y `nextCursor`. Sin período ni cursor se conserva el listado anterior. `GET /api/transactions/spending?period=30d` devuelve monto y cantidad por categoría de débito, además del total. Los períodos usan el calendario de Lima. |
| #28 | `POST /api/statements/send` recibe `month`, `year` y `password` de 12–64 caracteres ASCII sin espacios. Envía un PDF AES-256 al correo registrado y devuelve 204 cuando el proveedor acepta el envío. |
| Auditoría | `POST /api/audit/events` acepta entre 1 y 50 eventos `screen_view` con el identificador `screen`. Requiere un token de acceso y guarda los eventos con el usuario de la sesión. Devuelve 204. |

El código de confirmación es de un solo uso. El despliegue necesita Brevo o Resend para entregar OTP y estados de cuenta. Configura las credenciales en el servidor. Render recibe tráfico a través de Cloudflare y su balanceador; el Blueprint CIS configura `TRUST_PROXY_HOPS=2` para resolver la IP del cliente desde la cadena confiable. En producción las operaciones protegidas requieren un país reconocido.

## Verificación

```bash
npm run typecheck
npm run test:ci
npm run build
npm audit
```

Para incluir la integración HTTP y la base real, apunta `DATABASE_URL` a la base temporal de pruebas, aplica `npm run prisma:migrate` y ejecuta `RUN_NOVABANK_DATABASE_TESTS=1 npm run test:ci`. Las pruebas crean y limpian cuentas aisladas y simulan la entrega externa de correo. El workflow `API - pruebas` ejecuta estas verificaciones automáticamente.

Para ejecutar la versión compilada localmente usa `npm start`.

## Despliegue

El Blueprint `../render.yaml` usa `back/` como directorio raíz. El servicio de CIS compila la API y aplica las migraciones al iniciar. El chequeo `/health/db` comprueba la conexión con PostgreSQL. Configura `API_BASE_URL` en GitHub o pásala al ejecutar **API - smoke test**. Con una cuenta de prueba, verifica que `GET /api/transactions/spending` sobre HTTPS devuelve los totales.

- Guarda `DATABASE_URL` en Render con TLS habilitado. El Blueprint genera la clave de cifrado y los secretos JWT para una base nueva. Si reutilizas datos cifrados, guarda también la clave original de la base. La app consume la API y el acceso PostgreSQL queda en el servidor.
- Configura uno de los pares `BREVO_API_KEY` y `BREVO_FROM_EMAIL`, o `RESEND_API_KEY` y `RESEND_FROM`, con un remitente verificado. Prueba la llegada de los OTP, el restablecimiento de contraseña y el PDF de estado de cuenta en un buzón autorizado.
- Configura `DNI_PROVIDER_TOKEN` con acceso al servicio de DNI de Decolecta. Con la variable activa, el registro comprueba el OTP y contrasta los nombres ingresados con el documento antes de crear la cuenta. La consulta pública de nombres por DNI queda disponible para los documentos ficticios de Docker.
- Configura las tres variables de Cloudinary de [`.env.example`](.env.example) para las referencias faciales. Las imágenes nuevas usan entrega autenticada con enlaces temporales que consume el backend. Antes de incorporar datos personales, revisa las referencias públicas anteriores y la verificación de presencia en el ingreso facial.
- El comparador usa YuNet y SFace cuantizado de OpenCV. Requiere Python 3.11 o posterior con pip. Ejecuta `npm run rostro:instalar` al compilar y habilita `OPENCV_LOCAL=1` al iniciar. El proceso se enlaza a `127.0.0.1:8080` y la API espera a que carguen los modelos. El Blueprint incorpora estos pasos y ajusta el asignador de memoria para el plan gratuito. Las imágenes se comparan en memoria usando similitud facial. La métrica de similitud no acredita por sí sola la presencia física.
- Conserva `CORS_ORIGIN` vacío para un servicio exclusivo de móviles. Para un cliente web, configura sus orígenes HTTPS exactos. `TRUST_PROXY_HOPS=2` corresponde a Cloudflare y al balanceador de Render y permite obtener la IP cliente sin confiar en cabeceras arbitrarias enviadas desde la app.
- Las altas y los cambios de contraseña usan Argon2id. El primer inicio de sesión correcto actualiza los hashes bcrypt cuando la contraseña cabe en el límite de bcrypt de 72 bytes. Las contraseñas anteriores que superen ese límite pueden sustituirse desde el cambio o restablecimiento de contraseña.
