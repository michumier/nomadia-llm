import type { SupabaseClient } from "@supabase/supabase-js";
import type { Turnos } from "@/nucleo/puertos";
import type { Database } from "./database.types";

// Espera de forma que se pueda cancelar. Devuelve false si la señal se cancela antes.
function dormir(ms: number, señal: AbortSignal): Promise<boolean> {
  return new Promise((resolver) => {
    if (señal.aborted) return resolver(false);
    const alCancelar = () => {
      clearTimeout(temporizador);
      resolver(false);
    };
    const temporizador = setTimeout(() => {
      señal.removeEventListener("abort", alCancelar);
      resolver(true);
    }, ms);
    señal.addEventListener("abort", alCancelar, { once: true });
  });
}

// El límite por minuto se cuenta en la base (`pedir_turno`): vale para todas las pestañas y funciones a la vez.
export function crearTurnosSupabase(cliente: SupabaseClient<Database>, limitePorMinuto: number): Turnos {
  return {
    async esperarTurno(señal) {
      while (!señal.aborted) {
        const { data, error } = await cliente.rpc("pedir_turno", { p_limite: limitePorMinuto });
        if (error) throw new Error(`No se pudo pedir turno: ${error.message}`);
        if (data === 0) return true;
        if (!(await dormir(data * 1000, señal))) return false;
      }
      return false;
    },
  };
}
