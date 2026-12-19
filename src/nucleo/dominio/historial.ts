import { esCategoria, NOMBRE_CATEGORIA } from "./categorias";
import { esEstado, NOMBRE_ESTADO } from "./tablero";

export const TIPOS_EVENTO = ["creado", "clasificado", "estado", "categoria", "categoria_confirmada"] as const;
export type TipoEvento = (typeof TIPOS_EVENTO)[number];

export function esTipoEvento(valor: unknown): valor is TipoEvento {
  return typeof valor === "string" && (TIPOS_EVENTO as readonly string[]).includes(valor);
}

export type EventoHistorial = {
  readonly id: number;
  readonly tipo: TipoEvento;
  readonly de: string | null;
  readonly a: string | null;
  // null = lo hizo el sistema (importación o clasificador)
  readonly autor: string | null;
  readonly fecha: string;
};

function nombreCategoria(slug: string | null): string {
  const conocida = esCategoria(slug) ? slug : null;
  return conocida ? NOMBRE_CATEGORIA[conocida] : "otra categoría";
}

function nombreEstado(valor: string | null): string {
  return esEstado(valor) ? NOMBRE_ESTADO[valor] : "otro estado";
}

export function describirEvento(evento: EventoHistorial): { readonly quien: string; readonly que: string } {
  switch (evento.tipo) {
    case "creado":
      return { quien: evento.autor ?? "Sistema", que: "El correo entró en el buzón." };
    case "clasificado":
      return { quien: "Clasificador", que: `Propuso «${nombreCategoria(evento.a)}» y lo asignó a su responsable.` };
    case "estado":
      return {
        quien: evento.autor ?? "Sistema",
        que: `Lo movió de ${nombreEstado(evento.de)} a ${nombreEstado(evento.a)}.`,
      };
    case "categoria":
      return {
        quien: evento.autor ?? "Sistema",
        que: `Cambió la categoría de «${nombreCategoria(evento.de)}» a «${nombreCategoria(evento.a)}».`,
      };
    case "categoria_confirmada":
      return { quien: evento.autor ?? "Sistema", que: `Confirmó la categoría «${nombreCategoria(evento.a)}».` };
  }
}
