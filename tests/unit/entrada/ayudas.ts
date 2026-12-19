import type { ResultadoClasificado } from "@/nucleo/casos/clasificar-correo";
import type { EstadoCola } from "@/nucleo/dominio/cola";
import type { Correo } from "@/nucleo/dominio/correo";
import type { CorreoEntrante } from "@/nucleo/dominio/importacion";
import type { ColaTickets, FilaImportada, TicketReservado } from "@/nucleo/puertos";

export function entrante(n: number, cambios: Partial<CorreoEntrante> = {}): CorreoEntrante {
  const id = `T-${String(n).padStart(3, "0")}`;
  return {
    id,
    recibidoEn: "2026-03-01T09:00:00+01:00",
    nombre: `Persona ${n}`,
    email: `persona${n}@agencia.example`,
    asunto: `Factura ${n}`,
    cuerpo: `Hola, falta la factura número ${n}.`,
    ...cambios,
  };
}

export function archivo(correos: readonly unknown[]): string {
  return JSON.stringify(correos);
}

// Un correo con el formato del enunciado (claves en inglés)
export function crudo(n: number, cambios: Record<string, unknown> = {}): Record<string, unknown> {
  const c = entrante(n);
  return { id: c.id, received_at: c.recibidoEn, from_name: c.nombre, from_email: c.email, subject: c.asunto, body: c.cuerpo, ...cambios };
}

type Fila = {
  externo: string | null;
  correo: Correo;
  origen: "email" | "manual";
  estado: "pendiente" | "procesando" | "clasificado" | "fallido";
  reserva: string | null; intentos: number;
  error: string | null;
  categoria: string | null;
  vencido: boolean;
};

// Imita lo que hace la base (reservar sin repetir, ignorar una reserva ajena) para probar los casos de uso
// sin Supabase. La concurrencia real la garantiza `for update skip locked`, que se prueba en tests/db.
export type ColaEnMemoria = ColaTickets & {
  filas: Fila[];
  guardados: ResultadoClasificado[];
  importaciones: CorreoEntrante[][];
  reinicios: { borrarManuales: boolean }[];
  // Cuántas llamadas a `guardar` fallan, como si la base no respondiera
  fallarGuardar: number;
  fallarEstado: boolean;
};

let contador = 0;

function idDe(f: Fila, i: number): string {
  return f.externo ?? `manual-${i + 1}`;
}

export function colaEnMemoria(): ColaEnMemoria {
  const cola: ColaEnMemoria = {
    filas: [],
    guardados: [],
    importaciones: [],
    reinicios: [],
    fallarGuardar: 0,
    fallarEstado: false,

    async importar(correos) {
      cola.importaciones.push([...correos]);
      return correos.map((c): FilaImportada => {
        const existente = cola.filas.find((f) => f.externo === c.id);
        if (!existente) {
          cola.filas.push({ externo: c.id, correo: c, origen: "email", estado: "pendiente", reserva: null, intentos: 0, error: null, categoria: null, vencido: false });
          return { idExterno: c.id, resultado: "nuevo" };
        }
        const igual = existente.correo.cuerpo === c.cuerpo && existente.correo.asunto === c.asunto;
        return { idExterno: c.id, resultado: igual ? "repetido" : "distinto" };
      });
    },

    async reiniciar(correos, borrarManuales) {
      cola.reinicios.push({ borrarManuales });
      cola.filas = cola.filas.filter((f) => f.origen === "manual" && !borrarManuales);
      return cola.importar(correos);
    },

    async crearManual(correo) {
      if (cola.filas.filter((f) => f.origen === "manual").length >= 2) return { ok: false, motivo: "demasiadas_altas" };
      cola.filas.push({ externo: null, correo, origen: "manual", estado: "pendiente", reserva: null, intentos: 0, error: null, categoria: null, vencido: false });
      return { ok: true, id: `manual-${cola.filas.length}` };
    },

    async reclamar(cuantos, ticket) {
      const reservados: TicketReservado[] = [];
      cola.filas.forEach((f, i) => {
        if (reservados.length >= cuantos) return;
        const id = idDe(f, i);
        const elegible = ticket
          ? id === ticket && (f.estado === "pendiente" || f.estado === "fallido")
          : f.estado === "pendiente" || (f.estado === "fallido" && f.vencido);
        if (!elegible) return;
        contador += 1;
        f.estado = "procesando";
        f.reserva = `reserva-${contador}`;
        if (ticket) f.intentos = 0;
        reservados.push({ id, reserva: f.reserva, correo: f.correo });
      });
      return reservados;
    },

    async guardar(ticket, resultado) {
      if (cola.fallarGuardar > 0) {
        cola.fallarGuardar -= 1;
        throw new Error("la base no responde");
      }
      const fila = cola.filas.find((f, i) => idDe(f, i) === ticket.id);
      if (!fila || fila.reserva !== ticket.reserva) return false;
      fila.estado = "clasificado";
      fila.reserva = null;
      fila.categoria = resultado.clasificacion.categoria;
      cola.guardados.push(resultado);
      return true;
    },

    async marcarFallido(ticket, error) {
      const fila = cola.filas.find((f, i) => idDe(f, i) === ticket.id);
      if (!fila || fila.reserva !== ticket.reserva) return false;
      fila.estado = "fallido";
      fila.reserva = null;
      fila.intentos += 1;
      fila.error = error;
      return true;
    },

    async estado(): Promise<EstadoCola> {
      if (cola.fallarEstado) throw new Error("sin estado");
      const n = (e: Fila["estado"]) => cola.filas.filter((f) => f.estado === e).length;
      return {
        total: cola.filas.length,
        clasificados: n("clasificado"),
        pendientes: n("pendiente"),
        procesando: n("procesando"),
        fallidos: n("fallido"),
        reintentoProgramado: n("fallido"),
        disponibles: n("pendiente") + cola.filas.filter((f) => f.estado === "fallido" && f.vencido).length,
      };
    },
  };
  return cola;
}
