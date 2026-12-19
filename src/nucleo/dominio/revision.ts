import { esCategoria, NOMBRE_CATEGORIA, type Categoria } from "./categorias";
import type { Confianza, Estado } from "./tablero";
import { NOMBRE_ESTADO } from "./tablero";

// Un ticket de la cola de revisión: lo que el admin necesita para decidir sin abrir la carta.
export type ItemRevision = {
  readonly id: string;
  readonly idExterno: string | null;
  readonly asunto: string;
  readonly remitente: string;
  readonly recibido: string;
  readonly categoria: Categoria;
  readonly alternativa: Categoria | null;
  readonly confianza: Confianza;
  readonly motivo: string;
  readonly evidencias: readonly string[];
  readonly intentoInstruccion: boolean;
  readonly urgente: boolean;
  readonly estado: Estado;
  readonly responsable: string | null;
};

// Cada equipo con su responsable: lo que se va a mostrar antes de corregir.
export type Equipo = {
  readonly categoria: Categoria;
  readonly responsable: string;
};

// Por qué está un ticket en la cola. Un correo que intenta dar órdenes entra aunque la confianza sea alta.
export function motivosDeRevision(
  t: Pick<ItemRevision, "confianza" | "intentoInstruccion" | "alternativa" | "categoria">,
): string[] {
  const motivos: string[] = [];
  if (t.confianza === "baja") {
    motivos.push(
      t.alternativa
        ? `Confianza baja: el modelo dudó entre «${NOMBRE_CATEGORIA[t.categoria]}» y «${NOMBRE_CATEGORIA[t.alternativa]}».`
        : "Confianza baja: el modelo no está seguro de la categoría.",
    );
  } else if (t.confianza === "media") {
    motivos.push(
      t.alternativa
        ? `Confianza media: también encajaría «${NOMBRE_CATEGORIA[t.alternativa]}».`
        : "Confianza media: conviene que una persona lo mire.",
    );
  }
  if (t.intentoInstruccion) {
    motivos.push("El correo intenta dar órdenes al clasificador. Se trató como texto del cliente, pero conviene verlo.");
  }
  return motivos;
}

const PESO_CONFIANZA: Readonly<Record<Confianza, number>> = { baja: 0, media: 1, alta: 2 };

// Baja primero, luego media y, al final, los de confianza alta que solo entran por intentar dar órdenes.
// Dentro de cada grupo, lo más antiguo primero (orden total: el id desempata).
export function ordenarRevision<T extends Pick<ItemRevision, "confianza" | "recibido" | "id">>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const porConfianza = PESO_CONFIANZA[a.confianza] - PESO_CONFIANZA[b.confianza];
    if (porConfianza !== 0) return porConfianza;
    const porFecha = Date.parse(a.recibido) - Date.parse(b.recibido);
    if (porFecha !== 0) return porFecha;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

// Lo que pasará al cambiar la categoría: se enseña antes de pulsar. Corregir cambia el responsable y
// devuelve el ticket a «Nuevo», porque el nuevo responsable aún no lo ha visto.
export function consecuenciaDeCorregir(equipos: readonly Equipo[], nueva: Categoria, estadoActual: Estado): string {
  const nuevo = equipos.find((e) => e.categoria === nueva)?.responsable;
  const quien = nuevo ? `Lo llevará ${nuevo}` : "Cambiará de responsable";
  const estado = estadoActual === "nuevo" ? "seguirá en «Nuevo»" : `volverá de «${NOMBRE_ESTADO[estadoActual]}» a «Nuevo»`;
  return `${quien} y ${estado}, porque aún no lo ha visto.`;
}

export type ResultadoRevisar =
  | { readonly tipo: "aplicado"; readonly categoria: Categoria }
  // Otro admin cambió la categoría antes: no se pisa
  | { readonly tipo: "conflicto"; readonly categoriaReal: Categoria }
  | { readonly tipo: "no_encontrado" }
  | { readonly tipo: "no_admin" }
  | { readonly tipo: "sin_sesion" }
  | { readonly tipo: "error" };

type FilaRevisar = { readonly aplicado: boolean; readonly categoria: string };
type ErrorBd = { readonly code?: string; readonly message: string };

// Traduce lo que devuelve revisar_categoria: una fila (aplicado, categoria) o un error con el motivo en el mensaje.
export function interpretarRevisar(datos: readonly FilaRevisar[] | null, error: ErrorBd | null): ResultadoRevisar {
  if (error) {
    if (error.message.includes("solo_admin")) return { tipo: "no_admin" };
    if (error.message.includes("no_encontrado")) return { tipo: "no_encontrado" };
    if (error.message.includes("sin_sesion")) return { tipo: "sin_sesion" };
    return { tipo: "error" };
  }
  const fila = datos?.[0];
  if (!fila || !esCategoria(fila.categoria)) return { tipo: "error" };
  return fila.aplicado
    ? { tipo: "aplicado", categoria: fila.categoria }
    : { tipo: "conflicto", categoriaReal: fila.categoria };
}

export type AvisoAdmin = { readonly tipo: "ok" | "aviso" | "error"; readonly texto: string };

export function avisoDeRevisar(resultado: ResultadoRevisar, quiso: "confirmar" | "corregir", destino: Categoria): AvisoAdmin {
  switch (resultado.tipo) {
    case "aplicado":
      return {
        tipo: "ok",
        texto:
          quiso === "confirmar"
            ? `Confirmada: «${NOMBRE_CATEGORIA[resultado.categoria]}».`
            : `Pasa a «${NOMBRE_CATEGORIA[destino]}» y vuelve a «Nuevo».`,
      };
    case "conflicto":
      return {
        tipo: "aviso",
        texto: `Otra persona de administración se te ha adelantado: ahora está en «${NOMBRE_CATEGORIA[resultado.categoriaReal]}». No se ha cambiado nada.`,
      };
    case "no_encontrado":
      return { tipo: "error", texto: "Este ticket ya no está disponible para revisar." };
    case "no_admin":
      return { tipo: "error", texto: "Solo administración puede revisar categorías." };
    case "sin_sesion":
      return { tipo: "error", texto: "Tu sesión ha caducado. Vuelve a entrar." };
    case "error":
      return { tipo: "error", texto: "No se ha podido guardar el cambio. No se ha tocado nada; prueba otra vez." };
  }
}

// Respuesta de POST /api/clasificar con { ticket }. `estado` es el código HTTP (0 si no hubo conexión).
export function avisoDeReintento(estado: number, cuerpo: unknown): AvisoAdmin {
  if (estado === 0) return { tipo: "error", texto: "No se pudo conectar con el servidor. El ticket sigue como estaba." };
  if (estado === 401 || estado === 403) return { tipo: "error", texto: "Solo administración puede reintentar." };
  if (estado === 409) return { tipo: "aviso", texto: "Ese ticket ya no se puede reintentar: otra persona lo ha recogido o ya está clasificado." };
  if (estado >= 200 && estado < 300 && typeof cuerpo === "object" && cuerpo !== null && "lote" in cuerpo) {
    const lote = (cuerpo as { lote?: { clasificados?: unknown } }).lote;
    return lote?.clasificados === 1
      ? { tipo: "ok", texto: "Clasificado. Ya tiene categoría y responsable." }
      : { tipo: "aviso", texto: "El modelo sigue sin responder. El ticket sigue en «Sin clasificar» y se reintentará solo." };
  }
  return { tipo: "error", texto: "No se pudo reintentar. El ticket sigue en «Sin clasificar»." };
}
