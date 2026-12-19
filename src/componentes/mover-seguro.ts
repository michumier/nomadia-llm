import { moverTicketAccion } from "@/app/(app)/acciones";
import type { ResultadoMover } from "@/nucleo/dominio/mover";

// La acción puede fallar antes de llegar al servidor (sin red, servidor caído): se trata como un error
// más de mover, para que la tarjeta vuelva a su sitio con un aviso en vez de romper la pantalla.
export async function moverSeguro(id: string, de: string, a: string): Promise<ResultadoMover> {
  try {
    return await moverTicketAccion(id, de, a);
  } catch {
    return { tipo: "error" };
  }
}
