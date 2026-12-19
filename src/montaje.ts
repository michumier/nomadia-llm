import "server-only";
import { crearModeloNvidia, leerConfigNvidia } from "@/adaptadores/nvidia/modelo-nvidia";
import { crearClienteServicio } from "@/adaptadores/supabase/cliente-servicio";
import { crearColaSupabase } from "@/adaptadores/supabase/cola";
import { crearTurnosSupabase } from "@/adaptadores/supabase/turnos";
import type { DependenciasLote } from "@/nucleo/casos/procesar-lote";
import { leerTopes, type Topes } from "@/nucleo/dominio/limites";
import type { ColaTickets } from "@/nucleo/puertos";

// Une cada puerto con su adaptador. Solo código de servidor: usa la clave secreta de Supabase.
export function montarCola(): { cola: ColaTickets; topes: Topes } {
  return { cola: crearColaSupabase(crearClienteServicio()), topes: leerTopes(process.env) };
}

// Aparte porque necesita la clave del modelo: leer el estado de la cola no debería pedirla.
export function montarClasificador(): DependenciasLote & { topes: Topes } {
  const topes = leerTopes(process.env);
  const cliente = crearClienteServicio();
  return {
    cola: crearColaSupabase(cliente),
    turnos: crearTurnosSupabase(cliente, topes.llamadasLlmPorMinuto),
    modelo: crearModeloNvidia(leerConfigNvidia(process.env)),
    registrar: (mensaje, error) => console.error(mensaje, error instanceof Error ? error.message : "error desconocido"),
    topes,
  };
}
