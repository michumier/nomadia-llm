import { esEstado, NOMBRE_ESTADO, type Estado } from "./tablero";

export type ResultadoMover =
  | { readonly tipo: "movido"; readonly estado: Estado }
  // Otra persona lo movió antes: no se pisa, y se dice dónde está de verdad
  | { readonly tipo: "conflicto"; readonly estadoReal: Estado }
  | { readonly tipo: "no_encontrado" }
  | { readonly tipo: "sin_sesion" }
  | { readonly tipo: "error" };

type FilaMover = { readonly movido: boolean; readonly estado: string };
type ErrorBd = { readonly code?: string; readonly message: string };

// Traduce lo que devuelve la función mover_ticket (ver la migración de funciones de usuario):
// una fila (movido, estado) o un error con el código 'no_encontrado' o 'sin_sesion' en el mensaje.
export function interpretarRespuestaMover(
  datos: readonly FilaMover[] | null,
  error: ErrorBd | null,
): ResultadoMover {
  if (error) {
    if (error.message.includes("no_encontrado")) return { tipo: "no_encontrado" };
    if (error.message.includes("sin_sesion")) return { tipo: "sin_sesion" };
    return { tipo: "error" };
  }
  const fila = datos?.[0];
  if (!fila || !esEstado(fila.estado)) return { tipo: "error" };
  return fila.movido ? { tipo: "movido", estado: fila.estado } : { tipo: "conflicto", estadoReal: fila.estado };
}

export type AvisoMover = { readonly tipo: "ok" | "aviso" | "error"; readonly texto: string; readonly deshacer: boolean };

// El texto que ve la persona. Siempre dice qué ha pasado con la tarjeta.
export function avisoDeMover(resultado: ResultadoMover, destino: Estado): AvisoMover {
  switch (resultado.tipo) {
    case "movido":
      return { tipo: "ok", texto: `Movido a ${NOMBRE_ESTADO[resultado.estado]}.`, deshacer: true };
    case "conflicto":
      return {
        tipo: "aviso",
        texto: `Ya lo han movido a ${NOMBRE_ESTADO[resultado.estadoReal]}. Lo he recolocado ahí; no se ha cambiado nada.`,
        deshacer: false,
      };
    case "no_encontrado":
      return { tipo: "error", texto: "Este ticket ya no está en tu tablero.", deshacer: false };
    case "sin_sesion":
      return { tipo: "error", texto: "Tu sesión ha caducado. Vuelve a entrar para mover tickets.", deshacer: false };
    case "error":
      return {
        tipo: "error",
        texto: `No se ha podido mover a ${NOMBRE_ESTADO[destino]}. La tarjeta ha vuelto a su sitio.`,
        deshacer: false,
      };
  }
}
