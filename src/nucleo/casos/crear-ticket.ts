import type { ErroresAlta } from "../dominio/alta-manual";
import { validarAlta } from "../dominio/alta-manual";
import type { LimitesImportacion } from "../dominio/limites";
import type { ColaTickets } from "../puertos";

export type ResultadoCrear =
  | { ok: true; id: string }
  | { ok: false; motivo: "invalido"; errores: ErroresAlta }
  | { ok: false; motivo: "demasiadas_altas" };

// Quien llama ya comprobó que `adminId` es un admin con sesión. La clasificación la lanza quien llama
// después de crear: aquí solo se valida y se guarda como «pendiente».
export async function crearTicketManual(
  dependencias: { cola: ColaTickets },
  entrada: unknown,
  adminId: string,
  opciones: { limites: Pick<LimitesImportacion, "maxCuerpo">; topePorMinuto: number },
): Promise<ResultadoCrear> {
  const alta = validarAlta(entrada, opciones.limites);
  if (!alta.ok) return { ok: false, motivo: "invalido", errores: alta.errores };
  const creado = await dependencias.cola.crearManual(alta.correo, adminId, opciones.topePorMinuto);
  return creado.ok ? creado : { ok: false, motivo: creado.motivo };
}
