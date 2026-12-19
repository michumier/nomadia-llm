import type { SupabaseClient } from "@supabase/supabase-js";
import { esRol, type Rol } from "@/nucleo/dominio/acceso";
import type { Database } from "./database.types";

export type Perfil = {
  readonly id: string;
  readonly nombre: string;
  readonly rol: Rol;
  readonly cargo: string | null;
};

// Una cuenta sin perfil devuelve null: no ve ningún ticket y la app la trata como si no hubiera sesión.
export async function leerPerfil(
  supabase: SupabaseClient<Database>,
  id: string,
): Promise<Perfil | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, job_title")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    throw new Error(`No se pudo leer el perfil: ${error.message}`);
  }
  if (!data || !esRol(data.role)) {
    return null;
  }
  return { id: data.id, nombre: data.full_name, rol: data.role, cargo: data.job_title };
}
