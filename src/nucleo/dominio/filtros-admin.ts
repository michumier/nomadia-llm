import { esCategoria, type Categoria } from "./categorias";
import type { ClasificacionTicket } from "./carta";
import { esEstado, type Estado } from "./tablero";

// «Sin clasificar» son los fallidos; «En cola», lo que aún espera o está siendo clasificado.
export type Situacion = Estado | "sin_clasificar" | "en_cola";

export const SITUACIONES_ESPECIALES = ["sin_clasificar", "en_cola"] as const;

export function esSituacion(valor: unknown): valor is Situacion {
  return esEstado(valor) || (typeof valor === "string" && (SITUACIONES_ESPECIALES as readonly string[]).includes(valor));
}

export type FiltroAdmin = {
  readonly categoria: Categoria | null;
  readonly responsable: string | null;
  readonly situacion: Situacion | null;
};

export const SIN_FILTRO: FiltroAdmin = { categoria: null, responsable: null, situacion: null };

type Parametros = Readonly<Record<string, string | readonly string[] | undefined>>;

function primero(valor: string | readonly string[] | undefined): string | null {
  const texto = Array.isArray(valor) ? valor[0] : valor;
  return typeof texto === "string" && texto !== "" ? texto : null;
}

// La URL la puede escribir cualquiera: lo que no se reconoce se ignora en vez de romper la pantalla.
// El responsable solo vale si es uno de los conocidos (así nunca llega un texto raro a la consulta).
export function leerFiltro(parametros: Parametros, responsablesConocidos: readonly string[]): FiltroAdmin {
  const categoria = primero(parametros.categoria);
  const responsable = primero(parametros.responsable);
  const situacion = primero(parametros.estado);
  return {
    categoria: esCategoria(categoria) ? categoria : null,
    responsable: responsable !== null && responsablesConocidos.includes(responsable) ? responsable : null,
    situacion: esSituacion(situacion) ? situacion : null,
  };
}

// Mantiene el resto de filtros y cambia solo los indicados: cada botón de filtro es un enlace.
export function hrefConFiltro(base: string, filtro: FiltroAdmin, cambio: Partial<FiltroAdmin>): string {
  const final = { ...filtro, ...cambio };
  const parametros = new URLSearchParams();
  if (final.situacion) parametros.set("estado", final.situacion);
  if (final.categoria) parametros.set("categoria", final.categoria);
  if (final.responsable) parametros.set("responsable", final.responsable);
  const texto = parametros.toString();
  return texto ? `${base}?${texto}` : base;
}

export function hayFiltro(filtro: FiltroAdmin): boolean {
  return filtro.categoria !== null || filtro.responsable !== null || filtro.situacion !== null;
}

export type CriterioSituacion =
  | { readonly estado: Estado }
  | { readonly clasificacion: readonly ClasificacionTicket[] };

// Traduce la situación elegida a lo que se pregunta a la base.
export function criterioDeSituacion(situacion: Situacion): CriterioSituacion {
  if (situacion === "sin_clasificar") return { clasificacion: ["fallido"] };
  if (situacion === "en_cola") return { clasificacion: ["pendiente", "procesando"] };
  return { estado: situacion };
}
