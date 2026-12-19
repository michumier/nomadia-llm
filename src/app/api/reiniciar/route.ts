import { z } from "zod";
import { errorJson, exigirAdminApi, json } from "@/adaptadores/web/api-admin";
import { leerArchivoPorDefecto } from "@/adaptadores/web/archivo-por-defecto";
import { reiniciarDemo } from "@/nucleo/casos/reiniciar-demo";
import { montarClasificador } from "@/montaje";

export const dynamic = "force-dynamic";
// En el peor caso, la prueba de los dos modelos con sus esperas de turno ronda los 100 s
export const maxDuration = 120;

const Cuerpo = z.object({ borrarManuales: z.boolean().default(false) }).strict();

// Borra lo importado y reimporta data/emails.json, solo si el modelo responde. No clasifica:
// de eso se encarga el mismo bucle de lotes que la importación.
export async function POST(request: Request): Promise<Response> {
  const acceso = await exigirAdminApi(request, { cuerpoJson: true });
  if (!acceso.ok) return acceso.respuesta;
  const cuerpo = Cuerpo.safeParse(await request.json().catch(() => ({})));
  if (!cuerpo.success) return errorJson(400, "cuerpo", "Petición no válida.");
  try {
    const { topes, ...dependencias } = montarClasificador();
    const resultado = await reiniciarDemo(dependencias, await leerArchivoPorDefecto(), {
      borrarManuales: cuerpo.data.borrarManuales,
      limites: topes.importacion,
    });
    if (!resultado.ok) {
      return errorJson(resultado.motivo === "archivo_invalido" ? 500 : 503, resultado.motivo, resultado.mensaje);
    }
    return json(resultado.resumen);
  } catch (error) {
    console.error("Reinicio fallido:", error instanceof Error ? error.message : "error desconocido");
    return errorJson(500, "reinicio", "No se pudo reiniciar la demo.");
  }
}
