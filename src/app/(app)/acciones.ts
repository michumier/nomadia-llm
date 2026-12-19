"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { moverTicket } from "@/adaptadores/supabase/consultas";
import { obtenerSesion } from "@/adaptadores/supabase/sesion";
import type { ResultadoMover } from "@/nucleo/dominio/mover";
import { ESTADOS } from "@/nucleo/dominio/tablero";

const Entrada = z.object({ id: z.uuid(), de: z.enum(ESTADOS), a: z.enum(ESTADOS) });

// Los datos de una Server Action llegan del navegador: se validan aunque los envíe nuestra pantalla.
// Quién puede mover qué lo decide la función de la base (mover_ticket), no esta acción.
export async function moverTicketAccion(id: string, de: string, a: string): Promise<ResultadoMover> {
  const entrada = Entrada.safeParse({ id, de, a });
  if (!entrada.success) return { tipo: "error" };

  try {
    const sesion = await obtenerSesion();
    if (!sesion) return { tipo: "sin_sesion" };
    return await moverTicket(sesion.supabase, entrada.data.id, entrada.data.de, entrada.data.a);
  } catch (error) {
    console.error("Mover ticket:", error instanceof Error ? error.message : "error desconocido");
    return { tipo: "error" };
  } finally {
    // También si falló o hubo conflicto: la pantalla debe volver a mostrar lo que hay de verdad
    revalidatePath("/", "layout");
  }
}
