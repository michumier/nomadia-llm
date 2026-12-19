import { horaCorta } from "./fechas";

// Los mensajes de error que guarda la cola son nuestros (nunca texto del proveedor): aquí se
// explican con más calma. Un mensaje desconocido se enseña tal cual, sin inventar una causa.
const EXPLICACIONES: ReadonlyArray<readonly [string, string]> = [
  ["no respondió a tiempo", "El modelo tardó demasiado en responder."],
  ["límite de peticiones", "El proveedor del modelo ha llegado a su límite de peticiones. Se vuelve a probar en un rato."],
  ["no respondió", "El modelo no ha respondido."],
  ["no cumple el esquema", "El modelo respondió con un formato que no vale, así que no se ha guardado su respuesta."],
  ["se cortó", "La clasificación se interrumpió antes de terminar."],
  ["No se pudo guardar", "El modelo respondió, pero no se pudo guardar el resultado."],
];

export function explicarFallo(ultimoError: string | null): string {
  if (!ultimoError) return "No se pudo clasificar.";
  const conocido = EXPLICACIONES.find(([clave]) => ultimoError.includes(clave));
  return conocido ? conocido[1] : `No se pudo clasificar: ${ultimoError}`;
}

// El cron despierta la cola cada 5 minutos: un reintento vencido no es instantáneo.
export function describirReintento(proximo: string | null, ahora: Date): string {
  if (proximo === null) {
    return "Ya no se reintenta sola (lleva más de 24 horas fallando). Usa «Reintentar».";
  }
  const cuando = new Date(proximo);
  if (Number.isNaN(cuando.getTime())) return "Se reintentará sola.";
  if (cuando.getTime() <= ahora.getTime()) {
    return "El reintento automático está al llegar (se comprueba cada 5 minutos).";
  }
  return `Se reintentará sola hacia las ${horaCorta(proximo)}.`;
}
