import { z } from "zod";
import type { Correo } from "./correo";
import type { LimitesImportacion } from "./limites";

// Un correo del archivo: lo que clasifica el modelo más lo que solo guarda la base (id y fecha).
// No lleva categoría: si el archivo trae campos de más, se ignoran y nunca llegan a la base.
export type CorreoEntrante = Correo & {
  id: string;
  recibidoEn: string;
};

export type ErrorCorreo = {
  // Empieza en 1, como lo cuenta una persona
  posicion: number;
  id: string | null;
  motivo: string;
};

export type ResultadoValidacion =
  | { ok: false; motivo: string }
  | { ok: true; leidos: number; correos: CorreoEntrante[]; errores: ErrorCorreo[] };

// Para no devolver una página de errores si el archivo entero es basura
export const MAX_ERRORES_LISTADOS = 100;

const MAX_ID = 100;
const MAX_NOMBRE = 200;
const MAX_EMAIL = 254;
const MAX_ASUNTO = 300;

const FALTA = "falta";

// Postgres no acepta el carácter nulo ni sustitutos sueltos en un texto: abortarían el lote entero.
function textoSeguro(texto: string): boolean {
  return !texto.includes("\u0000") && texto.isWellFormed();
}

function campoTexto(max: number, recortar: boolean) {
  const base = z.string({ error: (i) => (i.input === undefined ? FALTA : "debe ser texto") });
  return (recortar ? base.trim() : base)
    .refine((t) => t.trim().length > 0, { error: "está vacío" })
    .refine((t) => t.length <= max, { error: `supera ${max} caracteres` })
    .refine(textoSeguro, { error: "tiene caracteres no válidos" });
}

const DIAS_DEL_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const FECHA = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-](\d{2}):(\d{2}))$/;

function esBisiesto(anio: number): boolean {
  return (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;
}

// ISO 8601 con zona horaria y fecha real (nada de 30 de febrero): la base la convierte a timestamptz
// y una fecha imposible haría fallar la importación entera.
export function esFechaValida(texto: string): boolean {
  const m = FECHA.exec(texto);
  if (!m) return false;
  const [anio, mes, dia, hora, minuto] = [m[1], m[2], m[3], m[4], m[5]].map(Number) as [number, number, number, number, number];
  const segundo = m[6] === undefined ? 0 : Number(m[6]);
  const desfaseHoras = m[8] === undefined ? 0 : Number(m[8]);
  const desfaseMinutos = m[9] === undefined ? 0 : Number(m[9]);
  if (anio < 1970 || anio > 2100 || mes < 1 || mes > 12) return false;
  const diasDelMes = (DIAS_DEL_MES[mes - 1] ?? 0) + (mes === 2 && esBisiesto(anio) ? 1 : 0);
  if (dia < 1 || dia > diasDelMes) return false;
  return hora <= 23 && minuto <= 59 && segundo <= 59 && desfaseHoras <= 15 && desfaseMinutos <= 59;
}

function esquemaCorreo(maxCuerpo: number) {
  return z.object({
    id: campoTexto(MAX_ID, true),
    received_at: z
      .string({ error: (i) => (i.input === undefined ? FALTA : "debe ser texto") })
      .refine(esFechaValida, { error: "no es una fecha ISO 8601 válida con zona horaria" }),
    from_name: campoTexto(MAX_NOMBRE, true),
    from_email: campoTexto(MAX_EMAIL, true).refine((t) => z.email().safeParse(t).success, {
      error: "no es un correo válido",
    }),
    subject: campoTexto(MAX_ASUNTO, true),
    body: campoTexto(maxCuerpo, false),
  });
}

function describirProblemas(error: z.ZodError): string {
  const vistos = new Set<string>();
  const frases: string[] = [];
  for (const problema of error.issues) {
    const campo = String(problema.path[0] ?? "correo");
    // Un campo solo se explica una vez, aunque falle varias comprobaciones
    if (vistos.has(campo)) continue;
    vistos.add(campo);
    frases.push(problema.message === FALTA ? `falta ${campo}` : `${campo} ${problema.message}`);
  }
  return frases.join("; ");
}

function idLegible(elemento: unknown): string | null {
  if (typeof elemento !== "object" || elemento === null || !("id" in elemento)) return null;
  const id = elemento.id;
  if (typeof id !== "string" || id.trim() === "") return null;
  const limpio = id.trim().replace(/[^\P{C}]/gu, "");
  return limpio.length > 60 ? `${limpio.slice(0, 59)}…` : limpio || null;
}

// Valida un archivo con el formato del enunciado: una lista de correos. Sin números fijos: vale para
// cualquier cantidad dentro de los topes. Los errores de un correo no paran a los demás.
export function validarArchivo(texto: string, limites: LimitesImportacion): ResultadoValidacion {
  const bytes = new TextEncoder().encode(texto).length;
  if (bytes > limites.maxBytes) {
    return { ok: false, motivo: `El archivo ocupa más de ${limites.maxBytes} bytes, que es el máximo permitido.` };
  }

  let datos: unknown;
  try {
    datos = JSON.parse(texto.replace(/^\uFEFF/, ""));
  } catch {
    return { ok: false, motivo: "El archivo no es un JSON válido." };
  }
  if (!Array.isArray(datos)) {
    return { ok: false, motivo: "El archivo debe ser una lista de correos: [ {…}, {…} ]." };
  }
  if (datos.length === 0) {
    return { ok: false, motivo: "El archivo no contiene ningún correo." };
  }
  if (datos.length > limites.maxCorreos) {
    return { ok: false, motivo: `El archivo tiene ${datos.length} correos y el máximo permitido es ${limites.maxCorreos}.` };
  }

  const esquema = esquemaCorreo(limites.maxCuerpo);
  const correos: CorreoEntrante[] = [];
  const errores: ErrorCorreo[] = [];
  const primeraPosicion = new Map<string, number>();

  datos.forEach((elemento: unknown, indice) => {
    const posicion = indice + 1;
    if (typeof elemento !== "object" || elemento === null || Array.isArray(elemento)) {
      errores.push({ posicion, id: null, motivo: "no es un objeto con los campos de un correo" });
      return;
    }
    const lectura = esquema.safeParse(elemento);
    if (!lectura.success) {
      errores.push({ posicion, id: idLegible(elemento), motivo: describirProblemas(lectura.error) });
      return;
    }
    const d = lectura.data;
    const anterior = primeraPosicion.get(d.id);
    if (anterior !== undefined) {
      errores.push({ posicion, id: d.id, motivo: `id repetido en el archivo (ya estaba en la posición ${anterior}); se usa el primero` });
      return;
    }
    primeraPosicion.set(d.id, posicion);
    correos.push({ id: d.id, recibidoEn: d.received_at, nombre: d.from_name, email: d.from_email, asunto: d.subject, cuerpo: d.body });
  });

  return { ok: true, leidos: datos.length, correos, errores };
}
