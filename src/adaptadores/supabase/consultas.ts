import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

// Cuántos tickets deja ver RLS a quien tiene la sesión: el responsable, los suyos; el admin, todos.
export async function contarTicketsVisibles(supabase: SupabaseClient<Database>): Promise<number> {
  const { count, error } = await supabase
    .from("tickets")
    .select("id", { count: "exact", head: true });
  if (error) {
    throw new Error(`No se pudieron contar los tickets: ${error.message}`);
  }
  return count ?? 0;
}
