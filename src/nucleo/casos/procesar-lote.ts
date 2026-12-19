import {
  MIN_TIEMPO_NUEVO_LOTE_MS,
  PRESUPUESTO_LOTE_MS,
  TAMAÑO_LOTE,
  type EstadoCola,
  type MotivoParada,
  type ResumenLote,
} from "../dominio/cola";
import type { ColaTickets, ModeloLLM, TicketReservado, Turnos } from "../puertos";
import { OPCIONES_POR_DEFECTO, clasificarCorreo } from "./clasificar-correo";

export type DependenciasLote = {
  cola: ColaTickets;
  modelo: ModeloLLM;
  turnos: Turnos;
  // Para dejar rastro de un fallo de la base sin interrumpir el lote
  registrar?: (mensaje: string, error: unknown) => void;
};

export type OpcionesLote = {
  tamaño?: number;
  // Tiempo total del lote: debe acabar antes que la función que lo ejecuta
  presupuestoMs?: number;
  // Reintentar uno concreto
  ticket?: string;
};

export type ResultadoLote = ResumenLote & { duracionMs: number };

type Cierre = "clasificado" | "fallido" | "ignorado" | "sin_cerrar";

// Reserva un lote, lo clasifica en paralelo y cierra cada ticket por su cuenta: que uno falle
// no deja a los demás sin cerrar. Nunca lanza por un fallo de clasificación; sí si la base no responde al reservar.
export async function procesarLote(dependencias: DependenciasLote, opciones: OpcionesLote = {}): Promise<ResultadoLote> {
  const inicio = performance.now();
  const presupuesto = opciones.presupuestoMs ?? PRESUPUESTO_LOTE_MS;
  const reservados = await dependencias.cola.reclamar(opciones.tamaño ?? TAMAÑO_LOTE, opciones.ticket);
  // Lo que tardó la reserva se descuenta: el lote entero cabe en su presupuesto
  // Entero: AbortSignal.timeout no admite decimales
  const restante = Math.max(Math.floor(presupuesto - (performance.now() - inicio)), 1);

  const cierres = await Promise.all(reservados.map((t) => procesarUno(dependencias, t, restante)));
  const cuenta = (c: Cierre) => cierres.filter((x) => x === c).length;
  return {
    reclamados: reservados.length,
    clasificados: cuenta("clasificado"),
    fallidos: cuenta("fallido"),
    sinCerrar: cuenta("ignorado") + cuenta("sin_cerrar"),
    duracionMs: Math.round(performance.now() - inicio),
  };
}

async function procesarUno(d: DependenciasLote, ticket: TicketReservado, restanteMs: number): Promise<Cierre> {
  const tiempos = { ...OPCIONES_POR_DEFECTO, intentoMs: Math.min(OPCIONES_POR_DEFECTO.intentoMs, restanteMs), presupuestoMs: restanteMs };
  try {
    const r = await clasificarCorreo(d, ticket.correo, tiempos);
    if (r.ok) {
      return (await d.cola.guardar(ticket, r.resultado)) ? "clasificado" : "ignorado";
    }
    return (await d.cola.marcarFallido(ticket, r.error.mensaje)) ? "fallido" : "ignorado";
  } catch (error) {
    d.registrar?.(`No se pudo cerrar el ticket ${ticket.id}`, error);
    // La base falló al guardar: se intenta dejarlo «fallido». Si tampoco puede, la reserva caduca sola.
    try {
      return (await d.cola.marcarFallido(ticket, "No se pudo guardar la clasificación")) ? "fallido" : "ignorado";
    } catch (segundo) {
      d.registrar?.(`Tampoco se pudo marcar fallido el ticket ${ticket.id}`, segundo);
      return "sin_cerrar";
    }
  }
}

export type ResultadoCola = ResumenLote & { lotes: number; motivo: MotivoParada | "tiempo"; estado: EstadoCola };

// Para quien no puede pedir lotes uno a uno (el despertador): encadena lotes mientras haya trabajo,
// quede tiempo y el modelo responda. El último lote recibe solo el tiempo que queda.
export async function procesarCola(
  dependencias: DependenciasLote,
  opciones: { duracionMs: number; tamaño?: number },
): Promise<ResultadoCola> {
  const inicio = performance.now();
  const total: ResumenLote = { reclamados: 0, clasificados: 0, fallidos: 0, sinCerrar: 0 };
  let lotes = 0;
  for (;;) {
    const restante = opciones.duracionMs - (performance.now() - inicio);
    if (lotes > 0 && restante < MIN_TIEMPO_NUEVO_LOTE_MS) {
      return { ...total, lotes, motivo: "tiempo", estado: await dependencias.cola.estado() };
    }
    const lote = await procesarLote(dependencias, { tamaño: opciones.tamaño, presupuestoMs: Math.min(restante, PRESUPUESTO_LOTE_MS) });
    lotes += 1;
    total.reclamados += lote.reclamados;
    total.clasificados += lote.clasificados;
    total.fallidos += lote.fallidos;
    total.sinCerrar += lote.sinCerrar;
    // Sin nada que reservar, lo que quede está en manos de otro proceso. Sin ningún acierto, el modelo está
    // caído: no se gasta otro lote, ya volverá el despertador.
    const estado = await dependencias.cola.estado();
    const acabado = estado.disponibles === 0 && estado.procesando === 0;
    if (acabado || lote.clasificados === 0) {
      const motivo = acabado ? "terminado" : lote.reclamados === 0 ? "sin_avance" : "modelo_caido";
      return { ...total, lotes, motivo, estado };
    }
  }
}
