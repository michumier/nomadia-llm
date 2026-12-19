import type { SupabaseClient } from "@supabase/supabase-js";
import type { ResultadoClasificado } from "@/nucleo/casos/clasificar-correo";
import type { EstadoCola } from "@/nucleo/dominio/cola";
import type { CorreoEntrante } from "@/nucleo/dominio/importacion";
import type { ColaTickets, FilaImportada, TicketReservado } from "@/nucleo/puertos";
import type { Database, Json } from "./database.types";

function aFilas(datos: { id_externo: string; resultado: string }[]): FilaImportada[] {
  return datos.map((f) => {
    if (f.resultado !== "nuevo" && f.resultado !== "repetido" && f.resultado !== "distinto") {
      throw new Error("La base devolvió un resultado de importación desconocido");
    }
    return { idExterno: f.id_externo, resultado: f.resultado };
  });
}

// Con las claves que espera la función SQL: solo los campos del correo, nunca nada más del archivo
function aJson(correos: readonly CorreoEntrante[]): Json {
  return correos.map((c) => ({
    id: c.id,
    from_name: c.nombre,
    from_email: c.email,
    subject: c.asunto,
    body: c.cuerpo,
    received_at: c.recibidoEn,
  }));
}

function modelRun(r: ResultadoClasificado): Json {
  return {
    modelo: r.modelo,
    version_prompt: r.versionPrompt,
    duracion_ms: r.duracionMs,
    intentos: r.intentos,
    llamadas: r.llamadas,
    tokens: r.tokens,
    votos: r.votos.map((v) => ({
      origen: v.origen,
      modelo: v.modelo,
      categoria: v.clasificacion.categoria,
      confianza: v.clasificacion.confianza,
    })),
  };
}

// Cliente con la clave secreta. Los mensajes de error de PostgREST no llevan claves ni datos del correo.
export function crearColaSupabase(cliente: SupabaseClient<Database>): ColaTickets {
  return {
    async importar(correos) {
      const { data, error } = await cliente.rpc("importar_correos", { p_lista: aJson(correos) });
      if (error) throw new Error(`No se pudo importar: ${error.message}`);
      return aFilas(data);
    },

    async reiniciar(correos, borrarManuales) {
      const { data, error } = await cliente.rpc("reiniciar_demo", {
        p_lista: aJson(correos),
        p_borrar_manuales: borrarManuales,
      });
      if (error) throw new Error(`No se pudo reiniciar la demo: ${error.message}`);
      return aFilas(data);
    },

    async crearManual(correo, adminId, topePorMinuto) {
      const { data, error } = await cliente.rpc("crear_ticket_manual", {
        p_from_name: correo.nombre,
        p_from_email: correo.email,
        p_subject: correo.asunto,
        p_body: correo.cuerpo,
        p_admin: adminId,
        p_tope_por_minuto: topePorMinuto,
      });
      if (error) {
        if (error.message.includes("demasiadas_altas")) return { ok: false, motivo: "demasiadas_altas" };
        throw new Error(`No se pudo crear el ticket: ${error.message}`);
      }
      return { ok: true, id: data };
    },

    async reclamar(cuantos, ticket) {
      const { data, error } = await cliente.rpc("reclamar_tickets", { p_cuantos: cuantos, p_ticket: ticket });
      if (error) throw new Error(`No se pudo reservar tickets: ${error.message}`);
      return data.map(
        (t): TicketReservado => ({
          id: t.id,
          reserva: t.claim_id,
          correo: { nombre: t.from_name, email: t.from_email, asunto: t.subject, cuerpo: t.body },
        }),
      );
    },

    async guardar(ticket, r) {
      const c = r.clasificacion;
      const { data, error } = await cliente.rpc("guardar_clasificacion", {
        p_ticket: ticket.id,
        p_claim_id: ticket.reserva,
        p_categoria: c.categoria,
        p_confianza: c.confianza,
        p_motivo: c.motivo,
        p_resumen: c.resumen,
        p_evidencias: c.evidencias,
        p_urgente: c.urgente,
        p_intento_instruccion: c.intentoDeInstruccion,
        p_model_run: modelRun(r),
        p_alternativa: c.categoriaAlternativa ?? undefined,
      });
      if (error) throw new Error(`No se pudo guardar la clasificación: ${error.message}`);
      return data;
    },

    async marcarFallido(ticket, mensaje) {
      const { data, error } = await cliente.rpc("marcar_fallido", {
        p_ticket: ticket.id,
        p_claim_id: ticket.reserva,
        p_error: mensaje,
      });
      if (error) throw new Error(`No se pudo marcar el fallo: ${error.message}`);
      return data;
    },

    async estado() {
      const { data, error } = await cliente.rpc("estado_cola");
      const f = data?.[0];
      if (error || !f) throw new Error(`No se pudo leer el estado de la cola: ${error?.message ?? "sin datos"}`);
      return {
        total: f.total,
        clasificados: f.clasificados,
        pendientes: f.pendientes,
        procesando: f.procesando,
        fallidos: f.fallidos,
        reintentoProgramado: f.reintento_programado,
        disponibles: f.disponibles,
      } satisfies EstadoCola;
    },
  };
}
