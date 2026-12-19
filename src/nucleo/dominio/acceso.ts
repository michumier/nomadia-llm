export const ROLES = ["admin", "responsable"] as const;

export type Rol = (typeof ROLES)[number];

export function esRol(valor: unknown): valor is Rol {
  return typeof valor === "string" && (ROLES as readonly string[]).includes(valor);
}

export function rutaInicial(rol: Rol): "/admin" | "/tablero" {
  return rol === "admin" ? "/admin" : "/tablero";
}

// Dónde puede estar cada rol. El admin también ve el tablero de los equipos (/admin/tablero),
// pero no el tablero personal de un responsable.
export function rutaPermitida(rol: Rol, ruta: string): boolean {
  const dentro = (base: string) => ruta === base || ruta.startsWith(`${base}/`);
  if (dentro("/admin")) return rol === "admin";
  if (dentro("/tablero") || dentro("/resumen")) return rol === "responsable";
  return true;
}
