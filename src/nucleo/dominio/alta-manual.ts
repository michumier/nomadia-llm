import { z } from "zod";
import type { Correo } from "./correo";
import type { LimitesImportacion } from "./limites";

export type ErroresAlta = Partial<Record<keyof Correo, string>>;

export type ResultadoAlta = { ok: true; correo: Correo } | { ok: false; errores: ErroresAlta };

function texto(etiqueta: string, max: number) {
  return z
    .string({ error: `Falta ${etiqueta}.` })
    .trim()
    .min(1, { error: `Falta ${etiqueta}.` })
    .max(max, { error: `${etiqueta[0]?.toUpperCase()}${etiqueta.slice(1)} supera ${max} caracteres.` })
    .refine((t) => !t.includes("\u0000") && t.isWellFormed(), { error: "Hay caracteres no válidos." });
}

// Alta manual: remitente, asunto y cuerpo. Sin categoría: la propone el modelo, como con cualquier correo.
export function validarAlta(entrada: unknown, limites: Pick<LimitesImportacion, "maxCuerpo">): ResultadoAlta {
  const esquema = z.object({
    nombre: texto("el nombre del remitente", 200),
    email: texto("el correo del remitente", 254).refine((t) => z.email().safeParse(t).success, {
      error: "El correo del remitente no es válido.",
    }),
    asunto: texto("el asunto", 300),
    cuerpo: texto("el cuerpo", limites.maxCuerpo),
  });
  const lectura = esquema.safeParse(entrada);
  if (lectura.success) return { ok: true, correo: lectura.data };
  const errores: ErroresAlta = {};
  for (const problema of lectura.error.issues) {
    const campo = problema.path[0];
    if (campo === "nombre" || campo === "email" || campo === "asunto" || campo === "cuerpo") {
      errores[campo] ??= problema.message;
    }
  }
  return { ok: false, errores };
}
