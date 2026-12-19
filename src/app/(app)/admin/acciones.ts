"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { revisarCategoria } from "@/adaptadores/supabase/consultas-admin";
import { obtenerSesion } from "@/adaptadores/supabase/sesion";
import { CATEGORIAS } from "@/nucleo/dominio/categorias";
import type { ResultadoRevisar } from "@/nucleo/dominio/revision";

const Entrada = z.object({ id: z.uuid(), de: z.enum(CATEGORIAS), a: z.enum(CATEGORIAS) });

// Confirmar es «a» igual a «de»; corregir, otra categoría. Los datos llegan del navegador y se validan.
// Quién puede revisar lo decide revisar_categoria (solo admin); aquí se corta antes para dar un mensaje claro.
export async function revisarCategoriaAccion(id: string, de: string, a: string): Promise<ResultadoRevisar> {
  const entrada = Entrada.safeParse({ id, de, a });
  if (!entrada.success) return { tipo: "error" };

  try {
    const sesion = await obtenerSesion();
    if (!sesion) return { tipo: "sin_sesion" };
    if (sesion.perfil.rol !== "admin") return { tipo: "no_admin" };
    return await revisarCategoria(sesion.supabase, entrada.data.id, entrada.data.de, entrada.data.a);
  } catch (error) {
    console.error("Revisar categoría:", error instanceof Error ? error.message : "error desconocido");
    return { tipo: "error" };
  } finally {
    // También si hubo conflicto: la pantalla debe enseñar lo que hay de verdad
    revalidatePath("/", "layout");
  }
}
