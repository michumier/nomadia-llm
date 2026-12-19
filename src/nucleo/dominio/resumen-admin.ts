import type { ClasificacionTicket } from "./carta";
import { ESTADOS, type Estado } from "./tablero";

export type FilaResumen = {
  readonly clasificacion: ClasificacionTicket;
  readonly estado: Estado | null;
  readonly responsableId: string | null;
};

export type Responsable = { readonly id: string; readonly nombre: string };

export type CuentaPorEstado = Record<Estado, number>;

export type ResumenAdmin = {
  // Siempre es porEstado + sinClasificar + enCola: las cifras de la pantalla suman el total
  readonly total: number;
  readonly porEstado: CuentaPorEstado;
  readonly sinClasificar: number;
  readonly enCola: number;
  readonly porResponsable: readonly { readonly responsable: Responsable; readonly porEstado: CuentaPorEstado; readonly total: number }[];
};

function ceros(): CuentaPorEstado {
  return { nuevo: 0, en_curso: 0, esperando_cliente: 0, resuelto: 0 };
}

export function resumirTickets(filas: readonly FilaResumen[], responsables: readonly Responsable[]): ResumenAdmin {
  const porEstado = ceros();
  const porResponsable = new Map(responsables.map((r) => [r.id, ceros()]));
  let sinClasificar = 0;
  let enCola = 0;

  for (const fila of filas) {
    if (fila.clasificacion === "fallido") sinClasificar += 1;
    else if (fila.clasificacion === "pendiente" || fila.clasificacion === "procesando") enCola += 1;
    else if (fila.estado) {
      porEstado[fila.estado] += 1;
      const suyo = fila.responsableId ? porResponsable.get(fila.responsableId) : undefined;
      if (suyo) suyo[fila.estado] += 1;
    }
  }

  return {
    total: ESTADOS.reduce((suma, e) => suma + porEstado[e], 0) + sinClasificar + enCola,
    porEstado,
    sinClasificar,
    enCola,
    porResponsable: [...responsables]
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
      .map((responsable) => {
        const cuenta = porResponsable.get(responsable.id) ?? ceros();
        return { responsable, porEstado: cuenta, total: ESTADOS.reduce((s, e) => s + cuenta[e], 0) };
      }),
  };
}
