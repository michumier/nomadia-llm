// Guarda en Vault la URL de /api/cola y su secreto, para que pg_cron pueda despertar la cola.
// Uso: COLA_URL=https://mi-app.vercel.app/api/cola COLA_SECRET=… npm run cola:configurar
// (más NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SECRET_KEY del proyecto al que apuntas; lo ya exportado
// manda sobre .env.local). El secreto no se imprime. Debe ser el mismo COLA_SECRET que usa la web.
import { crearClienteServicio } from "../src/adaptadores/supabase/cliente-servicio";

async function main() {
  const url = process.env.COLA_URL?.trim();
  const secreto = process.env.COLA_SECRET?.trim();
  if (!url || !secreto) {
    throw new Error("Faltan COLA_URL y/o COLA_SECRET en el entorno.");
  }
  let destino: URL;
  try {
    destino = new URL(url);
  } catch {
    throw new Error("COLA_URL no es una URL válida.");
  }
  if (destino.protocol !== "https:" && destino.hostname !== "localhost" && destino.hostname !== "127.0.0.1") {
    throw new Error("COLA_URL debe ser https (el secreto viaja en la petición).");
  }
  if (secreto.length < 24) {
    throw new Error("COLA_SECRET es demasiado corto: usa al menos 24 caracteres (por ejemplo, `openssl rand -hex 32`).");
  }
  const { error } = await crearClienteServicio().rpc("configurar_cola_automatica", { p_url: url, p_secreto: secreto });
  if (error) throw new Error(`No se pudo guardar en Vault: ${error.message}`);
  console.log(`Listo: el despertador llamará a ${destino.host}${destino.pathname} cada 5 min si hay trabajo.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Error desconocido");
  process.exit(1);
});
