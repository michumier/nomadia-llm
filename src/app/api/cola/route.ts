import { secretoCoincide, secretoDeCabecera } from "@/adaptadores/web/secreto";
import { errorJson, json } from "@/adaptadores/web/api-admin";
import { procesarCola } from "@/nucleo/casos/procesar-lote";
import { PRESUPUESTO_LOTE_MS } from "@/nucleo/dominio/cola";
import { montarClasificador } from "@/montaje";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// La llama pg_cron (vía pg_net) cada 5 min si hay trabajo vencido. Sin sesión: la protege un secreto
// compartido con Vault. Sigue lotes mientras quede tiempo, sin pasar de PRESUPUESTO_LOTE_MS en total.
export async function POST(request: Request): Promise<Response> {
  const esperado = process.env.COLA_SECRET;
  if (!esperado) return errorJson(503, "sin_configurar", "La cola automática no está configurada.");
  if (!secretoCoincide(secretoDeCabecera(request.headers.get("authorization")), esperado)) {
    return errorJson(401, "no_autorizado", "No autorizado.");
  }
  try {
    const resultado = await procesarCola(montarClasificador(), { duracionMs: PRESUPUESTO_LOTE_MS });
    const { estado, ...resumen } = resultado;
    return json({ ...resumen, estado });
  } catch (error) {
    console.error("Cola automática:", error instanceof Error ? error.message : "error desconocido");
    return errorJson(500, "cola", "No se pudo procesar la cola.");
  }
}
