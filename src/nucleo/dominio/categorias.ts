// Las cuatro categorías son fijas. La tabla `categories` repite estos slugs y añade el responsable;
// un test comprueba que ambas listas coinciden.
export const CATEGORIAS = ["reservas", "facturacion", "incidencias", "tecnico"] as const;

export type Categoria = (typeof CATEGORIAS)[number];

export const NOMBRE_CATEGORIA: Readonly<Record<Categoria, string>> = {
  reservas: "Reservas y modificaciones",
  facturacion: "Facturación y pagos",
  incidencias: "Incidencias en destino",
  tecnico: "Acceso y soporte técnico",
};

export function esCategoria(valor: unknown): valor is Categoria {
  return typeof valor === "string" && (CATEGORIAS as readonly string[]).includes(valor);
}

// Para botones y filtros, donde el nombre completo no cabe
export const NOMBRE_CORTO_CATEGORIA: Readonly<Record<Categoria, string>> = {
  reservas: "Reservas",
  facturacion: "Facturación",
  incidencias: "Incidencias",
  tecnico: "Técnico",
};
