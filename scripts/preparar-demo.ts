// Crea o restaura los usuarios y categorías de demostración, en local o en remoto.
// Uso: npm run demo:preparar          (lee .env.local)
// Para otro proyecto, exporta antes NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SECRET_KEY: lo ya exportado manda.
import { crearClienteServicio } from "../src/adaptadores/supabase/cliente-servicio";
import { prepararDemo } from "../src/adaptadores/supabase/preparar-demo";
import { USUARIOS_DEMO } from "../src/nucleo/dominio/usuarios-demo";

async function main() {
  const destino = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://sin-url").host;
  console.log(`Preparando la demo en ${destino}…`);
  await prepararDemo(crearClienteServicio());
  console.log(`Listo: ${USUARIOS_DEMO.length} usuarios y 4 categorías.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
