import type { Categoria } from "./categorias";
import { CONFIANZAS, type Confianza } from "./clasificacion";

// La confianza la define el esquema del clasificador; aquí solo se reutiliza
export { CONFIANZAS, type Confianza };

export const ESTADOS = ["nuevo", "en_curso", "esperando_cliente", "resuelto"] as const;
export type Estado = (typeof ESTADOS)[number];

export const NOMBRE_ESTADO: Readonly<Record<Estado, string>> = {
  nuevo: "Nuevo",
  en_curso: "En curso",
  esperando_cliente: "Esperando al cliente",
  resuelto: "Resuelto",
};

// Lo que se ve en una columna sin tarjetas: dice qué significa estar vacía, no solo «no hay nada».
export const TEXTO_COLUMNA_VACIA: Readonly<Record<Estado, string>> = {
  nuevo: "Bandeja limpia. Nada nuevo por aquí.",
  en_curso: "Nada entre manos ahora mismo.",
  esperando_cliente: "Ninguna agencia te debe respuesta.",
  resuelto: "Aún no has cerrado nada.",
};

export function esEstado(valor: unknown): valor is Estado {
  return typeof valor === "string" && (ESTADOS as readonly string[]).includes(valor);
}


export function esConfianza(valor: unknown): valor is Confianza {
  return typeof valor === "string" && (CONFIANZAS as readonly string[]).includes(valor);
}

// Lo que necesita una tarjeta. Solo datos simples: viaja del servidor al navegador.
export type Tarjeta = {
  readonly id: string;
  readonly remitente: string;
  readonly asunto: string;
  readonly resumen: string;
  readonly recibido: string;
  readonly urgente: boolean;
  readonly revisar: boolean;
  readonly estado: Estado;
  readonly categoria: Categoria;
  readonly confianza: Confianza;
  readonly responsable: string;
};

// Urgentes primero y, dentro de cada grupo, lo que lleva más tiempo esperando. Es un orden total
// (el id desempata) para que la tarjeta no salte de sitio entre dos cargas con los mismos datos.
export function ordenarTarjetas(tarjetas: readonly Tarjeta[]): Tarjeta[] {
  return [...tarjetas].sort((a, b) => {
    if (a.urgente !== b.urgente) return a.urgente ? -1 : 1;
    const porFecha = Date.parse(a.recibido) - Date.parse(b.recibido);
    if (porFecha !== 0) return porFecha;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export function agruparPorEstado(tarjetas: readonly Tarjeta[]): Record<Estado, Tarjeta[]> {
  const grupos: Record<Estado, Tarjeta[]> = { nuevo: [], en_curso: [], esperando_cliente: [], resuelto: [] };
  for (const tarjeta of ordenarTarjetas(tarjetas)) {
    grupos[tarjeta.estado].push(tarjeta);
  }
  return grupos;
}

// Movimiento optimista: la tarjeta cambia de columna antes de que responda el servidor.
export function moverEnLista(tarjetas: readonly Tarjeta[], id: string, a: Estado): Tarjeta[] {
  return tarjetas.map((t) => (t.id === id ? { ...t, estado: a } : t));
}

export function urgentesNuevos(tarjetas: readonly Tarjeta[]): number {
  return tarjetas.filter((t) => t.estado === "nuevo" && t.urgente).length;
}

// Lo mismo para el tablero del admin, que mira los cuatro equipos y no «lo suyo»
export const TEXTO_COLUMNA_VACIA_ADMIN: Readonly<Record<Estado, string>> = {
  nuevo: "Nada sin ver en este filtro.",
  en_curso: "Nada en curso en este filtro.",
  esperando_cliente: "Nadie espera respuesta de un cliente.",
  resuelto: "Nada resuelto todavía.",
};
