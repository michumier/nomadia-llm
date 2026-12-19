import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { esCategoria, type Categoria } from "@/nucleo/dominio/categorias";
import { esClasificacion, type Carta } from "@/nucleo/dominio/carta";
import { esTipoEvento, type EventoHistorial } from "@/nucleo/dominio/historial";
import { interpretarRespuestaMover, type ResultadoMover } from "@/nucleo/dominio/mover";
import { esConfianza, esEstado, type Estado, type Tarjeta } from "@/nucleo/dominio/tablero";
import type { Database } from "./database.types";

async function leerNombres(supabase: SupabaseClient<Database>): Promise<Map<string, string>> {
  const { data, error } = await supabase.from("profiles").select("id, full_name");
  if (error) {
    throw new Error(`No se pudieron leer los nombres: ${error.message}`);
  }
  return new Map(data.map((p) => [p.id, p.full_name]));
}

export type FiltroTarjetas = {
  // Para el tablero del admin: un solo equipo o un solo responsable. Sin filtro, lo que deje ver RLS.
  readonly categoria?: Categoria;
  readonly responsableId?: string;
};

// Las tarjetas del tablero. Quién ve cuáles lo decide RLS, no esta consulta: un responsable solo recibe
// las suyas aunque no se le pase ningún filtro.
export async function listarTarjetas(
  supabase: SupabaseClient<Database>,
  filtro: FiltroTarjetas = {},
): Promise<Tarjeta[]> {
  let consulta = supabase
    .from("tickets")
    .select(
      "id, from_name, subject, summary, received_at, urgent, needs_review, status, category, confidence, owner_id",
    )
    .eq("classification", "clasificado");
  if (filtro.categoria) consulta = consulta.eq("category", filtro.categoria);
  if (filtro.responsableId) consulta = consulta.eq("owner_id", filtro.responsableId);

  const [{ data, error }, nombres] = await Promise.all([consulta, leerNombres(supabase)]);
  if (error) {
    throw new Error(`No se pudieron leer los tickets: ${error.message}`);
  }

  const tarjetas: Tarjeta[] = [];
  for (const fila of data) {
    // La restricción de la tabla garantiza estos campos en un ticket clasificado; si no, se omite en vez de romper el tablero
    if (!esEstado(fila.status) || !esCategoria(fila.category) || !esConfianza(fila.confidence)) continue;
    tarjetas.push({
      id: fila.id,
      remitente: fila.from_name,
      asunto: fila.subject,
      resumen: fila.summary ?? "",
      recibido: fila.received_at,
      urgente: fila.urgent ?? false,
      revisar: fila.needs_review,
      estado: fila.status,
      categoria: fila.category,
      confianza: fila.confidence,
      responsable: (fila.owner_id && nombres.get(fila.owner_id)) || "Sin responsable",
    });
  }
  return tarjetas;
}

const ID = z.uuid();

// Un ticket ajeno, inexistente o con un id que no es un id dan el mismo resultado (null): no se revela cuál es.
export async function leerCarta(supabase: SupabaseClient<Database>, id: string): Promise<Carta | null> {
  if (!ID.safeParse(id).success) return null;

  const { data: t, error } = await supabase.from("tickets").select("*").eq("id", id).maybeSingle();
  if (error) {
    throw new Error(`No se pudo leer el ticket: ${error.message}`);
  }
  if (!t) return null;

  const [{ data: eventos, error: errorEventos }, nombres] = await Promise.all([
    supabase
      .from("ticket_events")
      .select("id, actor_id, type, from_value, to_value, created_at")
      .eq("ticket_id", id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false }),
    leerNombres(supabase),
  ]);
  if (errorEventos) {
    throw new Error(`No se pudo leer el historial: ${errorEventos.message}`);
  }

  const historial: EventoHistorial[] = [];
  for (const e of eventos) {
    if (!esTipoEvento(e.type)) continue;
    historial.push({
      id: e.id,
      tipo: e.type,
      de: e.from_value,
      a: e.to_value,
      autor: e.actor_id ? (nombres.get(e.actor_id) ?? "Alguien del equipo") : null,
      fecha: e.created_at,
    });
  }

  const clasificacion = esClasificacion(t.classification) ? t.classification : "pendiente";
  return {
    id: t.id,
    idExterno: t.external_id,
    remitente: t.from_name,
    email: t.from_email,
    asunto: t.subject,
    cuerpo: t.body,
    recibido: t.received_at,
    clasificacion,
    estado: esEstado(t.status) ? t.status : null,
    categoria: esCategoria(t.category) ? t.category : null,
    categoriaModelo: esCategoria(t.model_category) ? t.model_category : null,
    alternativa: esCategoria(t.alt_category) ? t.alt_category : null,
    confianza: esConfianza(t.confidence) ? t.confidence : null,
    motivo: t.reason,
    resumen: t.summary,
    evidencias: t.evidence ?? [],
    urgente: t.urgent ?? false,
    intentoInstruccion: t.injection_attempt ?? false,
    revisar: t.needs_review,
    responsable: t.owner_id ? (nombres.get(t.owner_id) ?? null) : null,
    ultimoError: t.last_error,
    proximoReintento: t.next_attempt_at,
    historial,
  };
}

// mover_ticket comprueba por su cuenta que el ticket es tuyo (o que eres admin) y que sigue en `de`.
export async function moverTicket(
  supabase: SupabaseClient<Database>,
  id: string,
  de: Estado,
  a: Estado,
): Promise<ResultadoMover> {
  const { data, error } = await supabase.rpc("mover_ticket", { p_ticket: id, p_de: de, p_a: a });
  return interpretarRespuestaMover(data, error);
}
