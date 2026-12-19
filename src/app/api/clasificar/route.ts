import { z } from "zod";
import { errorJson, exigirAdminApi, json } from "@/adaptadores/web/api-admin";
import { procesarLote } from "@/nucleo/casos/procesar-lote";
import { montarClasificador, montarCola } from "@/montaje";

export const dynamic = "force-dynamic";
// Debe ser un número literal (Next lo lee al compilar) y valer DURACION_MAXIMA_FUNCION_S: lo comprueba un test.
// El lote tiene 100 s de presupuesto; esto deja margen para reservar y guardar.
export const maxDuration = 120;

const Cuerpo = z.object({ ticket: z.uuid().optional() }).strict();

// GET: estado de la cola, sin tocar nada (para pintar el progreso al abrir la página).
export async function GET(request: Request): Promise<Response> {
  const acceso = await exigirAdminApi(request, { cuerpoJson: false });
  if (!acceso.ok) return acceso.respuesta;
  try {
    return json({ estado: await montarCola().cola.estado() });
  } catch (error) {
    console.error("Estado de la cola:", error instanceof Error ? error.message : "error desconocido");
    return errorJson(500, "estado", "No se pudo leer el estado de la cola.");
  }
}

// POST: un lote. Con { ticket } reintenta ese «sin clasificar» (empieza un ciclo nuevo de reintentos).
export async function POST(request: Request): Promise<Response> {
  const acceso = await exigirAdminApi(request, { cuerpoJson: true });
  if (!acceso.ok) return acceso.respuesta;
  const cuerpo = Cuerpo.safeParse(await request.json().catch(() => ({})));
  if (!cuerpo.success) return errorJson(400, "cuerpo", "Petición no válida.");
  try {
    const dependencias = montarClasificador();
    const ticket = cuerpo.data.ticket;
    const lote = await procesarLote(dependencias, ticket ? { ticket, tamaño: 1 } : {});
    if (ticket && lote.reclamados === 0) {
      return errorJson(409, "no_reintentable", "Ese ticket no se puede reintentar: ya está clasificado o en curso.");
    }
    return json({ lote, estado: await dependencias.cola.estado() });
  } catch (error) {
    console.error("Lote fallido:", error instanceof Error ? error.message : "error desconocido");
    return errorJson(500, "lote", "No se pudo procesar el lote. Los tickets siguen en la cola.");
  }
}
