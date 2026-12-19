import type { Categoria } from "./categorias";
import type { EventoHistorial } from "./historial";
import type { Confianza, Estado } from "./tablero";

export type ClasificacionTicket = "pendiente" | "procesando" | "clasificado" | "fallido";

export function esClasificacion(valor: unknown): valor is ClasificacionTicket {
  return valor === "pendiente" || valor === "procesando" || valor === "clasificado" || valor === "fallido";
}

// El ticket abierto: el correo tal como llegó y lo que el modelo propuso. Solo datos simples.
export type Carta = {
  readonly id: string;
  readonly idExterno: string | null;
  readonly remitente: string;
  readonly email: string;
  readonly asunto: string;
  readonly cuerpo: string;
  readonly recibido: string;
  readonly clasificacion: ClasificacionTicket;
  // Solo si está clasificado:
  readonly estado: Estado | null;
  readonly categoria: Categoria | null;
  readonly categoriaModelo: Categoria | null;
  readonly alternativa: Categoria | null;
  readonly confianza: Confianza | null;
  readonly motivo: string | null;
  readonly resumen: string | null;
  readonly evidencias: readonly string[];
  readonly urgente: boolean;
  readonly intentoInstruccion: boolean;
  readonly revisar: boolean;
  readonly responsable: string | null;
  readonly ultimoError: string | null;
  // Cuándo volverá a probar la cola sola; null si ya no insiste
  readonly proximoReintento: string | null;
  readonly historial: readonly EventoHistorial[];
};
