# NovaBank móvil

Aplicación de demostración con Expo SDK 57 (Expo 57.0.34), React Native 0.86 y React 19.2.3. Usa la [API de CIS](../back/README.md) para registrar movimientos y administrar preferencias.

## Requisitos

- Node.js 22.13 o posterior y npm. Las versiones efectivas están en `package-lock.json`.
- JDK 21, Android SDK Platform 36 y Android Studio o el emulador de Android. El proyecto nativo generado selecciona Gradle 9.3.1 y AGP 8.12.0. Conserva el nivel de lenguaje de la plantilla.
- Backend NovaBank migrado y ejecutándose. Para el catálogo local utiliza las semillas documentadas en el backend.

Consulta la [matriz de Expo SDK](https://docs.expo.dev/versions/latest/), la [compatibilidad de Gradle con Java](https://docs.gradle.org/current/userguide/compatibility.html#java_runtime) y las [versiones de Android Gradle Plugin](https://developer.android.com/build/releases/agp-8-12-0-release-notes).

## Configuración y ejecución

```bash
cp .env.example .env
npm ci
npx expo prebuild --platform android --no-install
npm run android
```

Configura `JAVA_HOME` con el JDK 21 y `ANDROID_HOME` con la ruta de tu SDK. El emulador Android accede a la API local mediante `10.0.2.2`. En un equipo físico usa la dirección HTTPS accesible de la API. Las variables con prefijo `EXPO_PUBLIC_` se incorporan al paquete móvil y deben contener valores publicables.

## Verificación y compilación

```bash
npx tsc --noEmit
npm run test:all
npx expo export --platform android
./android/gradlew --project-dir android --version
./android/gradlew --project-dir android :app:assembleDebug
npm audit
```

El APK de depuración se genera en `android/app/build/outputs/apk/debug/app-debug.apk`. Las carpetas nativas se regeneran desde la configuración Expo.

Para el APK distribuible, configura `EXPO_PUBLIC_API_URL` en el entorno `production` de EAS con la URL HTTPS del backend actualizado. Usa `npx eas-cli build --platform android --profile production` con la clave de firma del proyecto. El perfil valida la URL antes de compilar. Comprueba en un dispositivo físico que el servicio responda desde otra red y que el APK pueda iniciar sesión, recibir OTP de correo y completar los flujos con los proveedores configurados.

Para los flujos de demostración, usa una cuenta de desarrollo. En **Transferir**, completa el formulario y concede acceso a la ubicación en primer plano antes del OTP. La posición se usa en el teléfono. El servidor aplica el geocontrol por país de la IP.

En **Servicios**, abre un proveedor y pulsa **Usar código de prueba 10000002**. Antes del cobro, confirma con Face ID si está configurado o con tu contraseña. El recibo incluye un botón para volver al inicio. En **Retiro sin tarjeta**, elige el monto y confirma el OTP del correo antes de reservar saldo. En **Pago de tarjeta**, carga S/ 90 de deuda ficticia si la opción está disponible y confirma el pago con Face ID o contraseña. La carga está disponible una vez por cuenta.

En **Tarjeta**, bloquear, desbloquear y reportar robo o pérdida requiere el OTP enviado al correo. El bloqueo deshabilita CVV, límites, geocontrol y reporte. Los comprobantes de transferencia, servicios, QR y tarjeta comparten el diseño nativo adaptativo, muestran referencias reales cuando están disponibles y permiten compartir y volver al inicio. En **Perfil** puedes enviar el estado de cuenta. El PDF se protege con el DNI e incluye saldos de apertura y cierre para comparar con el saldo disponible de la app.

Durante el alta, el APK lee el documento en el equipo y permite corregir los nombres. Si el servidor tiene Decolecta activo, compara esos datos después de comprobar el OTP de registro.

En la pantalla del reverso el DNI azul conserva la lectura automática del código. Con DNI electrónico, muestra las líneas de letras y números de la parte inferior y pulsa **Leer reverso**. La cámara toma una captura para leer la zona MRZ en el equipo. La app coteja el número con el del frente y libera el archivo temporal al terminar la lectura. [Versiones del DNIe en Reniec](https://identidad.reniec.gob.pe/es/tramites-y-servicios1) · [Especificación TD1 de la OACI](https://www.icao.int/publications/Documents/9303_p5_cons_en.pdf#page=27).
