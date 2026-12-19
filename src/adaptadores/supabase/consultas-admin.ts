import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { esCategoria, CATEGORIAS, type Categoria } from "@/nucleo/dominio/categorias";
import { esClasificacion, type ClasificacionTicket } from "@/nucleo/dominio/carta";
import { criterioDeSituacion, type FiltroAdmin } from "@/nucleo/dominio/filtros-admin";
import {
  interpretarRevisar,
  ordenarRevision,
  type Equipo,
  type ItemRevision,
  type ResultadoRevisar,
} from "@/nucleo/dominio/revision";
import { resumirTickets, type Responsable, type ResumenAdmin } from "@/nucleo/dominio/resumen-admin";
import { esConfianza, esEstado, type Confianza, type Estado } from "@/nucleo/dominio/tablero";
import type { Database } from "./database.types";

// Todo esto lo lee el admin con su sesión: RLS le deja ver todo y a un responsable no le devuelve nada ajeno.
type Cliente = SupabaseClient<Database>;

export async function leerResponsables(supabase: Cliente): Promise<Responsable[]> {
  const { data, error } = await supabase.from("profiles").select("id, full_name").eq("role", "responsable");
  if (error) throw new Error(`No se pudieron leer los responsables: ${error.message}`);
  return data.map((p) => ({ id: p.id, nombre: p.full_name }));
}

// Quién lleva cada categoría hoy
export async function leerEquipos(supabase: Cliente): Promise<Equipo[]> {
  const [{ data, error }, responsables] = await Promise.all([
    supabase.from("categories").select("slug, owner_id"),
    leerResponsables(supabase),
  ]);
  if (error) throw new Error(`No se pudieron leer los equipos: ${error.message}`);
  const equipos: Equipo[] = [];
  for (const slug of CATEGORIAS) {
    const fila = data.find((c) => c.slug === slug);
    equipos.push({
      categoria: slug,
      responsable: responsables.find((r) => r.id === fila?.owner_id)?.nombre ?? "Sin responsable",
    });
  }
  return equipos;
}

export async function resumenAdmin(supabase: Cliente): Promise<ResumenAdmin> {
  const [{ data, error }, responsables] = await Promise.all([
    supabase.from("tickets").select("classification, status, owner_id"),
    leerResponsables(supabase),
  ]);
  if (error) throw new Error(`No se pudo leer el resumen: ${error.message}`);
  return resumirTickets(
    data.flatMap((t) =>
      esClasificacion(t.classification)
        ? [{ clasificacion: t.classification, estado: esEstado(t.status) ? t.status : null, responsableId: t.owner_id }]
        : [],
    ),
    responsables,
  );
}

// Cuántos tickets esperan una decisión del admin: para el aviso de la cabecera.
export async function contarPendientesAdmin(supabase: Cliente): Promise<{ revision: number; sinClasificar: number }> {
  const [revision, sinClasificar] = await Promise.all([
    supabase.from("tickets").select("id", { count: "exact", head: true }).eq("needs_review", true),
    supabase.from("tickets").select("id", { count: "exact", head: true }).eq("classification", "fallido"),
  ]);
  if (revision.error) throw new Error(`No se pudo contar la revisión: ${revision.error.message}`);
  if (sinClasificar.error) throw new Error(`No se pudo contar los fallidos: ${sinClasificar.error.message}`);
  return { revision: revision.count ?? 0, sinClasificar: sinClasificar.count ?? 0 };
}

export type FilaLista = {
  readonly id: string;
  readonly idExterno: string | null;
  readonly asunto: string;
  readonly remitente: string;
  readonly recibido: string;
  readonly clasificacion: ClasificacionTicket;
  readonly categoria: Categoria | null;
  readonly estado: Estado | null;
  readonly confianza: Confianza | null;
  readonly urgente: boolean;
  readonly revisar: boolean;
  readonly responsable: string | null;
};

// La lista de todos los tickets, con los filtros de la URL ya validados (ver leerFiltro).
export async function listarTickets(supabase: Cliente, filtro: FiltroAdmin): Promise<FilaLista[]> {
  let consulta = supabase
    .from("tickets")
    .select(
      "id, external_id, subject, from_name, received_at, classification, category, status, confidence, urgent, needs_review, owner_id",
    );
  if (filtro.categoria) consulta = consulta.eq("category", filtro.categoria);
  if (filtro.responsable) consulta = consulta.eq("owner_id", filtro.responsable);
  if (filtro.situacion) {
    const criterio = criterioDeSituacion(filtro.situacion);
    consulta = "estado" in criterio ? consulta.eq("status", criterio.estado) : consulta.in("classification", [...criterio.clasificacion]);
  }
  const [{ data, error }, responsables] = await Promise.all([
    consulta.order("received_at", { ascending: false }).order("id"),
    leerResponsables(supabase),
  ]);
  if (error) throw new Error(`No se pudieron leer los tickets: ${error.message}`);
  const nombres = new Map(responsables.map((r) => [r.id, r.nombre]));
  return data.flatMap((t): FilaLista[] =>
    esClasificacion(t.classification)
      ? [
          {
            id: t.id,
            idExterno: t.external_id,
            asunto: t.subject,
            remitente: t.from_name,
            recibido: t.received_at,
            clasificacion: t.classification,
            categoria: esCategoria(t.category) ? t.category : null,
            estado: esEstado(t.status) ? t.status : null,
            confianza: esConfianza(t.confidence) ? t.confidence : null,
            urgente: t.urgent ?? false,
            revisar: t.needs_review,
            responsable: t.owner_id ? (nombres.get(t.owner_id) ?? null) : null,
          },
        ]
      : [],
  );
}

export async function listarRevision(supabase: Cliente): Promise<ItemRevision[]> {
  const [{ data, error }, responsables] = await Promise.all([
    supabase
      .from("tickets")
      .select(
        "id, external_id, subject, from_name, received_at, category, alt_category, confidence, reason, evidence, injection_attempt, urgent, status, owner_id",
      )
      .eq("needs_review", true)
      .eq("classification", "clasificado"),
    leerResponsables(supabase),
  ]);
  if (error) throw new Error(`No se pudo leer la cola de revisión: ${error.message}`);
  const nombres = new Map(responsables.map((r) => [r.id, r.nombre]));
  const items: ItemRevision[] = [];
  for (const t of data) {
    // La tabla garantiza estos campos en un ticket clasificado; si no, se omite en vez de romper la cola
    if (!esCategoria(t.category) || !esConfianza(t.confidence) || !esEstado(t.status)) continue;
    items.push({
      id: t.id,
      idExterno: t.external_id,
      asunto: t.subject,
      remitente: t.from_name,
      recibido: t.received_at,
      categoria: t.category,
      alternativa: esCategoria(t.alt_category) ? t.alt_category : null,
      confianza: t.confidence,
      motivo: t.reason ?? "",
      evidencias: t.evidence ?? [],
      intentoInstruccion: t.injection_attempt ?? false,
      urgente: t.urgent ?? false,
      estado: t.status,
      responsable: t.owner_id ? (nombres.get(t.owner_id) ?? null) : null,
    });
  }
  return ordenarRevision(items);
}

export type Fallido = {
  readonly id: string;
  readonly idExterno: string | null;
  readonly asunto: string;
  readonly remitente: string;
  readonly recibido: string;
  readonly ultimoError: string | null;
  readonly proximoReintento: string | null;
};

export async function listarFallidos(supabase: Cliente): Promise<Fallido[]> {
  const { data, error } = await supabase
    .from("tickets")
    .select("id, external_id, subject, from_name, received_at, last_error, next_attempt_at")
    .eq("classification", "fallido")
    .order("received_at")
    .order("id");
  if (error) throw new Error(`No se pudieron leer los fallidos: ${error.message}`);
  return data.map((t) => ({
    id: t.id,
    idExterno: t.external_id,
    asunto: t.subject,
    remitente: t.from_name,
    recibido: t.received_at,
    ultimoError: t.last_error,
    proximoReintento: t.next_attempt_at,
  }));
}

const ID = z.uuid();

// `de` es la categoría que veía el admin: si ya ha cambiado, la función no toca nada y lo dice.
export async function revisarCategoria(
  supabase: Cliente,
  id: string,
  de: Categoria,
  a: Categoria,
): Promise<ResultadoRevisar> {
  if (!ID.safeParse(id).success) return { tipo: "no_encontrado" };
  const { data, error } = await supabase.rpc("revisar_categoria", { p_ticket: id, p_de: de, p_categoria: a });
  return interpretarRevisar(data, error);
}
