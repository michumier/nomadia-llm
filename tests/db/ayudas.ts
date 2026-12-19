import { existsSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Client } from "pg";
import type { Database } from "../../src/adaptadores/supabase/database.types";
import { USUARIOS_DEMO } from "../../src/nucleo/dominio/usuarios-demo";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

// Postgres de Supabase local (puertos propios 564xx). Se usa para preparar y vaciar datos de prueba.
const URL_BD = "postgresql://postgres:postgres@127.0.0.1:56422/postgres";

export type Cliente = SupabaseClient<Database>;

function variable(nombre: string): string {
  const valor = process.env[nombre];
  if (!valor) throw new Error(`Falta ${nombre}: arranca Supabase local y revisa .env.local`);
  return valor;
}

// Estas pruebas vacían tablas: nunca contra otra base que no sea la local
export function comprobarQueEsLocal(): void {
  const host = new URL(variable("NEXT_PUBLIC_SUPABASE_URL")).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error(`Las pruebas de base de datos solo corren contra Supabase local, no contra ${host}`);
  }
}

const opciones = { auth: { persistSession: false, autoRefreshToken: false } };

export function servicio(): Cliente {
  comprobarQueEsLocal();
  return createClient<Database>(variable("NEXT_PUBLIC_SUPABASE_URL"), variable("SUPABASE_SECRET_KEY"), opciones);
}

export function anonimo(): Cliente {
  comprobarQueEsLocal();
  return createClient<Database>(
    variable("NEXT_PUBLIC_SUPABASE_URL"),
    variable("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    opciones,
  );
}

// Sesión real: inicia sesión con correo y contraseña y llama con el JWT del usuario
export async function entrarComo(email: string, password?: string): Promise<Cliente> {
  const cliente = anonimo();
  const clave = password ?? USUARIOS_DEMO.find((u) => u.email === email)?.password;
  if (!clave) throw new Error(`No hay contraseña de demostración para ${email}`);
  const { error } = await cliente.auth.signInWithPassword({ email, password: clave });
  if (error) throw new Error(`No se pudo entrar como ${email}: ${error.message}`);
  return cliente;
}

export async function sql<T extends object = Record<string, unknown>>(
  consulta: string,
  parametros: unknown[] = [],
): Promise<T[]> {
  comprobarQueEsLocal();
  const bd = new Client({ connectionString: URL_BD });
  await bd.connect();
  try {
    const { rows } = await bd.query(consulta, parametros);
    return rows as T[];
  } finally {
    await bd.end();
  }
}

export async function vaciar(): Promise<void> {
  await sql("truncate public.tickets, public.ticket_events, public.llm_turns restart identity cascade");
}

export type CorreoPrueba = {
  id: string;
  from_name: string;
  from_email: string;
  subject: string;
  body: string;
  received_at: string;
};

// Correos inventados: nada de emails.json
export function correo(n: number, cambios: Partial<CorreoPrueba> = {}): CorreoPrueba {
  return {
    id: `TEST-${String(n).padStart(3, "0")}`,
    from_name: `Remitente ${n}`,
    from_email: `remitente${n}@agencia.example`,
    subject: `Asunto de prueba ${n}`,
    body: `Cuerpo inventado del correo ${n}.`,
    received_at: new Date(Date.UTC(2026, 0, 1, 9, n)).toISOString(),
    ...cambios,
  };
}

export async function importar(servicioBd: Cliente, correos: CorreoPrueba[]) {
  const { data, error } = await servicioBd.rpc("importar_correos", { p_lista: correos });
  if (error) throw new Error(`importar_correos: ${error.message}`);
  return data;
}

export async function idDeTicket(externalId: string): Promise<string> {
  const filas = await sql<{ id: string }>("select id from public.tickets where external_id = $1", [externalId]);
  const fila = filas[0];
  if (!fila) throw new Error(`No existe el ticket ${externalId}`);
  return fila.id;
}

// Recorre el camino real de la cola: importar -> reclamar -> guardar_clasificacion
export async function crearClasificado(
  servicioBd: Cliente,
  n: number,
  categoria: "reservas" | "facturacion" | "incidencias" | "tecnico",
  confianza: "alta" | "media" | "baja" = "alta",
): Promise<string> {
  await importar(servicioBd, [correo(n)]);
  const id = await idDeTicket(correo(n).id);
  const { data: reservados, error } = await servicioBd.rpc("reclamar_tickets", { p_cuantos: 1, p_ticket: id });
  if (error) throw new Error(`reclamar_tickets: ${error.message}`);
  const reserva = reservados[0];
  if (!reserva) throw new Error("No se pudo reservar el ticket de prueba");
  const { data: guardado, error: errorGuardar } = await servicioBd.rpc("guardar_clasificacion", {
    p_ticket: id,
    p_claim_id: reserva.claim_id,
    p_categoria: categoria,
    p_confianza: confianza,
    p_motivo: "Motivo de prueba",
    p_resumen: "Resumen de prueba",
    p_evidencias: ["Cuerpo inventado"],
    p_urgente: false,
    p_intento_instruccion: false,
    p_model_run: { modelo: "simulado" },
  });
  if (errorGuardar || !guardado) throw new Error(`guardar_clasificacion: ${errorGuardar?.message ?? "no aplicado"}`);
  return id;
}
