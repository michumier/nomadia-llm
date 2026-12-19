import type { LimitesImportacion } from "../dominio/limites";
import { MAX_ERRORES_LISTADOS, validarArchivo, type CorreoEntrante, type ErrorCorreo } from "../dominio/importacion";
import type { ColaTickets, FilaImportada } from "../puertos";

export type ResumenImportacion = {
  leidos: number;
  nuevos: number;
  repetidos: number;
  // Mismo id con otro contenido: se avisa y se conserva lo guardado
  distintos: number;
  erroneos: number;
  idsDistintos: string[];
  errores: ErrorCorreo[];
  erroresOmitidos: number;
};

export type ResultadoImportacion = { ok: true; resumen: ResumenImportacion } | { ok: false; motivo: string };

const TROZO = 100;

export function resumir(leidos: number, filas: readonly FilaImportada[], errores: readonly ErrorCorreo[]): ResumenImportacion {
  const cuenta = (r: FilaImportada["resultado"]) => filas.filter((f) => f.resultado === r).length;
  return {
    leidos,
    nuevos: cuenta("nuevo"),
    repetidos: cuenta("repetido"),
    distintos: cuenta("distinto"),
    erroneos: errores.length,
    idsDistintos: filas.filter((f) => f.resultado === "distinto").map((f) => f.idExterno).slice(0, MAX_ERRORES_LISTADOS),
    errores: errores.slice(0, MAX_ERRORES_LISTADOS),
    erroresOmitidos: Math.max(errores.length - MAX_ERRORES_LISTADOS, 0),
  };
}

// Se envía en trozos: es idempotente (un id ya guardado no se duplica), así que repetir tras un corte es seguro.
export async function importarLista(cola: ColaTickets, correos: readonly CorreoEntrante[]): Promise<FilaImportada[]> {
  const filas: FilaImportada[] = [];
  for (let i = 0; i < correos.length; i += TROZO) {
    filas.push(...(await cola.importar(correos.slice(i, i + TROZO))));
  }
  return filas;
}

export async function importarCorreos(
  dependencias: { cola: ColaTickets },
  texto: string,
  limites: LimitesImportacion,
): Promise<ResultadoImportacion> {
  const validacion = validarArchivo(texto, limites);
  if (!validacion.ok) return validacion;
  const filas = await importarLista(dependencias.cola, validacion.correos);
  return { ok: true, resumen: resumir(validacion.leidos, filas, validacion.errores) };
}
