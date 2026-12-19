import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { leer, urlSupabase } from "./entorno";

// Cliente con la clave secreta: salta RLS. Solo para código de servidor, y solo llama a las funciones
// del servidor (importar, reclamar, guardar…); no escribe en las tablas.
// `server-only` hace fallar el build si algún componente de cliente lo importa. Los scripts con tsx
// necesitan `--conditions=react-server` para que ese paquete no lance error fuera de Next.
export function crearClienteServicio(): SupabaseClient<Database> {
  return createClient<Database>(urlSupabase(), leer("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
