// Tiempos y reglas de la cola de clasificación. Los valores salen de DISENO.md, sección 5.

export const TAMAÑO_LOTE = 5;
// Cada correo termina antes de esto, segunda opinión incluida (clasificarCorreo lo respeta)
export const PRESUPUESTO_LOTE_MS = 100_000;
// maxDuration de las rutas que clasifican
export const DURACION_MAXIMA_FUNCION_S = 120;
// Lo que tarda una reserva en caducar. Debe coincidir con `reclamar_tickets` y `estado_cola` en SQL.
export const RESERVA_CADUCA_S = 150;
// Con menos tiempo que esto no se empieza otro lote: los correos se quedarían sin margen
export const MIN_TIEMPO_NUEVO_LOTE_MS = 45_000;

export const ESPERA_OTRA_SESION_MS = 3_000;
// Lotes seguidos sin ninguna clasificación antes de dejar de insistir
export const MAX_LOTES_FALLIDOS = 2;
// Esperas seguidas sin poder reservar nada (todo está en manos de otra pestaña)
export const MAX_ESPERAS_SEGUIDAS = 20;

export type EstadoCola = {
  total: number;
  clasificados: number;
  pendientes: number;
  procesando: number;
  fallidos: number;
  // Fallidos con un reintento automático por llegar
  reintentoProgramado: number;
  // Lo que un lote podría coger ahora: pendientes, fallidos con reintento vencido y reservas caducadas
  disponibles: number;
};

export type ResumenLote = {
  reclamados: number;
  clasificados: number;
  fallidos: number;
  // Tickets que no se pudieron cerrar (la reserva caducará y seguirán el calendario de reintentos)
  sinCerrar: number;
};

export type Seguimiento = { fallosSeguidos: number; esperasSeguidas: number };

export const SEGUIMIENTO_INICIAL: Seguimiento = { fallosSeguidos: 0, esperasSeguidas: 0 };

export type MotivoParada = "terminado" | "modelo_caido" | "sin_avance";

export type Paso =
  | { seguir: true; esperarMs: number; seguimiento: Seguimiento }
  | { seguir: false; motivo: MotivoParada; seguimiento: Seguimiento };

// Decide, tras cada lote, si se pide otro. Lo comparten el navegador, el script y la ruta del cron:
// ninguno puede quedarse en un bucle infinito si todo falla o si otro proceso tiene la cola.
export function siguientePaso(anterior: Seguimiento, lote: ResumenLote, estado: EstadoCola): Paso {
  if (estado.disponibles === 0 && estado.procesando === 0) {
    return { seguir: false, motivo: "terminado", seguimiento: SEGUIMIENTO_INICIAL };
  }
  if (lote.reclamados === 0) {
    const esperasSeguidas = anterior.esperasSeguidas + 1;
    const seguimiento = { fallosSeguidos: anterior.fallosSeguidos, esperasSeguidas };
    if (esperasSeguidas > MAX_ESPERAS_SEGUIDAS) return { seguir: false, motivo: "sin_avance", seguimiento };
    return { seguir: true, esperarMs: ESPERA_OTRA_SESION_MS, seguimiento };
  }
  if (lote.clasificados === 0) {
    const fallosSeguidos = anterior.fallosSeguidos + 1;
    const seguimiento = { fallosSeguidos, esperasSeguidas: 0 };
    if (fallosSeguidos >= MAX_LOTES_FALLIDOS) return { seguir: false, motivo: "modelo_caido", seguimiento };
    return { seguir: true, esperarMs: 0, seguimiento };
  }
  return { seguir: true, esperarMs: 0, seguimiento: SEGUIMIENTO_INICIAL };
}

// Lo que se dice al terminar el bucle. «Terminado» con fallidos no es «todo clasificado»: quedan tickets
// sin categoría y hay que decirlo (se reintentan solos, y el admin puede usar «Reintentar»).
export function mensajeDeParada(motivo: MotivoParada, estado: Pick<EstadoCola, "fallidos">): string {
  switch (motivo) {
    case "terminado":
      if (estado.fallidos > 0) {
        const quedan = estado.fallidos === 1 ? "Queda 1 ticket sin clasificar" : `Quedan ${estado.fallidos} tickets sin clasificar`;
        return `${quedan}. Se reintentarán solos; también puedes usar «Reintentar» en Revisión.`;
      }
      return "Todo clasificado.";
    case "modelo_caido":
      return "El modelo no responde. Los tickets siguen en la cola y se reintentarán solos.";
    case "sin_avance":
      return "Otra sesión está clasificando lo que queda.";
  }
}
