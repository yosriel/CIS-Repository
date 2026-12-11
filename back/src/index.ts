import { crearApp } from "./aplicacion";
import { env } from "./configuracion/entorno";
import { iniciarComparadorLocal } from "./libreria/comparadorLocal";

async function iniciar(): Promise<void> {
  if (env.OPENCV_LOCAL === "1" && !env.isLab) await iniciarComparadorLocal();
  crearApp().listen(env.PORT, () => {
    console.log(`API de NovaBank escuchando en el puerto ${env.PORT} (${env.NODE_ENV})`);
  });
}
void iniciar().catch((error: Error) => {
  console.error(error.message);
  process.exit(1);
});
