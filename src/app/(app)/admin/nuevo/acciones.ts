"use server";

import { after } from "next/server";
import { exigirSesion } from "@/adaptadores/supabase/sesion";
import { crearTicketManual } from "@/nucleo/casos/crear-ticket";
import { procesarLote } from "@/nucleo/casos/procesar-lote";
import type { ErroresAlta } from "@/nucleo/dominio/alta-manual";
import { montarClasificador } from "@/montaje";

type ValoresAlta = { nombre: string; email: string; asunto: string; cuerpo: string };

// `valores` devuelve lo escrito cuando algo falla: React vacía el formulario tras cada acción y no se debe perder el texto.
// `envio` cambia en cada respuesta para que el formulario se vuelva a pintar con esos valores.
export type EstadoAlta = { ok: boolean; mensaje?: string; errores?: ErroresAlta; valores?: ValoresAlta; envio?: number; ticket?: string };

export async function crearAlta(anterior: EstadoAlta, datos: FormData): Promise<EstadoAlta> {
  // Cada acción comprueba sesión y rol por su cuenta
  const { perfil } = await exigirSesion("admin");
  const texto = (n: string) => (typeof datos.get(n) === "string" ? String(datos.get(n)) : "");
  const valores: ValoresAlta = { nombre: texto("nombre"), email: texto("email"), asunto: texto("asunto"), cuerpo: texto("cuerpo") };
  const envio = (anterior.envio ?? 0) + 1;
  try {
    const dependencias = montarClasificador();
    const resultado = await crearTicketManual(dependencias, valores, perfil.id, {
      limites: dependencias.topes.importacion,
      topePorMinuto: dependencias.topes.altasManualesPorMinuto,
    });
    if (!resultado.ok) {
      return resultado.motivo === "invalido"
        ? { ok: false, errores: resultado.errores, valores, envio }
        : { ok: false, mensaje: "Demasiadas altas seguidas. Espera un minuto.", valores, envio };
    }
    // Se clasifica tras responder. Si esto se corta, el despertador recoge el «pendiente».
    after(async () => {
      try {
        await procesarLote(dependencias, { ticket: resultado.id, tamaño: 1 });
      } catch (error) {
        console.error("Clasificación del alta manual:", error instanceof Error ? error.message : "error desconocido");
      }
    });
    return { ok: true, mensaje: "Ticket creado. Se está clasificando: en unos segundos tendrá categoría y responsable.", envio, ticket: resultado.id };
  } catch (error) {
    console.error("Alta manual:", error instanceof Error ? error.message : "error desconocido");
    return { ok: false, mensaje: "No se ha podido crear el ticket. No se ha guardado nada; prueba otra vez.", valores, envio };
  }
}
