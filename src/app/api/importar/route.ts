import { errorJson, exigirAdminApi, json, leerCuerpoLimitado } from "@/adaptadores/web/api-admin";
import { leerArchivoPorDefecto } from "@/adaptadores/web/archivo-por-defecto";
import { importarCorreos } from "@/nucleo/casos/importar-correos";
import { montarCola } from "@/montaje";

export const dynamic = "force-dynamic";

// POST /api/importar            cuerpo = el JSON subido (lista de correos)
// POST /api/importar?archivo=defecto   importa data/emails.json
// Solo valida e inserta (todo «pendiente»): clasificar lo hace /api/clasificar, lote a lote.
export async function POST(request: Request): Promise<Response> {
  const acceso = await exigirAdminApi(request, { cuerpoJson: false });
  if (!acceso.ok) return acceso.respuesta;
  try {
    const { cola, topes } = montarCola();
    const defecto = new URL(request.url).searchParams.get("archivo") === "defecto";
    let texto: string;
    if (defecto) {
      texto = await leerArchivoPorDefecto();
    } else {
      const cuerpo = await leerCuerpoLimitado(request, topes.importacion.maxBytes);
      if (cuerpo === "demasiado_grande") {
        return errorJson(413, "demasiado_grande", `El archivo supera el máximo de ${topes.importacion.maxBytes} bytes.`);
      }
      texto = cuerpo;
    }
    const resultado = await importarCorreos({ cola }, texto, topes.importacion);
    if (!resultado.ok) return errorJson(400, "archivo_invalido", resultado.motivo);
    return json(resultado.resumen);
  } catch (error) {
    console.error("Importación fallida:", error instanceof Error ? error.message : "error desconocido");
    return errorJson(500, "importacion", "No se pudo importar. Inténtalo de nuevo: lo ya guardado no se duplica.");
  }
}
