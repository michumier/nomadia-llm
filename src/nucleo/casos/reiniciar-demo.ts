import { INSTRUCCIONES, construirEntrada } from "../dominio/prompt";
import { validarArchivo } from "../dominio/importacion";
import type { LimitesImportacion } from "../dominio/limites";
import type { ColaTickets, ModeloLLM, Turnos } from "../puertos";
import { resumir, type ResumenImportacion } from "./importar-correos";

export type ResultadoReinicio =
  | { ok: true; resumen: ResumenImportacion }
  | { ok: false; motivo: "archivo_invalido" | "modelo_no_responde" | "sin_turno"; mensaje: string };

const SONDA = {
  nombre: "Prueba de conexión",
  email: "sonda@nomadia.example",
  asunto: "Comprobación del servicio",
  cuerpo: "Hola, ¿podéis confirmarme que mi reserva NMD-00000 sigue activa? Gracias.",
};

// Una llamada real antes de borrar: si ningún modelo responde, todo lo reimportado se quedaría sin clasificar.
// Basta con que responda uno, porque la cola también usa el de reserva.
async function probarModelos(modelo: ModeloLLM, turnos: Turnos): Promise<"responde" | "modelo_no_responde" | "sin_turno"> {
  for (const rol of ["principal", "reserva"] as const) {
    try {
      // La espera de turno va aparte: con una importación en marcha puede tardar, y no es culpa del modelo
      if (!(await turnos.esperarTurno(AbortSignal.timeout(30_000)))) return "sin_turno";
      const r = await modelo.consultar({
        rol,
        razonamiento: "ninguno",
        instrucciones: INSTRUCCIONES,
        entrada: construirEntrada(SONDA),
        señal: AbortSignal.timeout(20_000),
      });
      if (r.ok) return "responde";
    } catch {
      // Se prueba con el siguiente
    }
  }
  return "modelo_no_responde";
}

// `texto` es el archivo por defecto. Si trae un solo correo erróneo no se borra nada: sería un fallo nuestro.
export async function reiniciarDemo(
  dependencias: { cola: ColaTickets; modelo: ModeloLLM; turnos: Turnos },
  texto: string,
  opciones: { borrarManuales: boolean; limites: LimitesImportacion },
): Promise<ResultadoReinicio> {
  const validacion = validarArchivo(texto, opciones.limites);
  if (!validacion.ok) return { ok: false, motivo: "archivo_invalido", mensaje: validacion.motivo };
  if (validacion.errores.length > 0) {
    return { ok: false, motivo: "archivo_invalido", mensaje: "El archivo por defecto tiene correos erróneos. No se ha borrado nada." };
  }
  const prueba = await probarModelos(dependencias.modelo, dependencias.turnos);
  if (prueba === "sin_turno") {
    return { ok: false, motivo: prueba, mensaje: "Hay una clasificación en marcha. Espera un minuto y vuelve a probar. No se ha borrado nada." };
  }
  if (prueba === "modelo_no_responde") {
    return { ok: false, motivo: prueba, mensaje: "El modelo no responde. No se ha borrado nada." };
  }
  const filas = await dependencias.cola.reiniciar(validacion.correos, opciones.borrarManuales);
  return { ok: true, resumen: resumir(validacion.leidos, filas, []) };
}
