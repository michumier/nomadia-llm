// Fase 3, contra Supabase local: estado de la cola, reservas simultáneas y despertador.
import { beforeEach, describe, expect, it } from "vitest";
import { crearColaSupabase } from "../../src/adaptadores/supabase/cola";
import { correo, entrarComo, importar, servicio, sql, vaciar } from "./ayudas";

const svc = servicio();

async function limpiarSecretos() {
  await sql("delete from vault.secrets where name in ('cola_url', 'cola_secreto')");
}

describe("estado_cola", () => {
  beforeEach(vaciar);

  it("cuenta cada estado y qué hay disponible ahora", async () => {
    await importar(svc, [correo(1), correo(2), correo(3), correo(4)]);
    await svc.rpc("reclamar_tickets", { p_cuantos: 1 });
    // Uno fallido con el reintento vencido y otro con reintento futuro
    await sql(
      `update public.tickets set classification = 'fallido', attempts = 1, first_failed_at = now(),
         next_attempt_at = now() - interval '1 minute' where external_id = 'TEST-002'`,
    );
    await sql(
      `update public.tickets set classification = 'fallido', attempts = 1, first_failed_at = now(),
         next_attempt_at = now() + interval '5 minutes' where external_id = 'TEST-003'`,
    );
    const estado = await crearColaSupabase(svc).estado();
    expect(estado).toEqual({
      total: 4, clasificados: 0, pendientes: 1, procesando: 1, fallidos: 2, reintentoProgramado: 2,
      // el pendiente + el fallido vencido
      disponibles: 2,
    });
  });

  it("una reserva caducada cuenta como disponible", async () => {
    await importar(svc, [correo(1)]);
    await svc.rpc("reclamar_tickets", { p_cuantos: 1 });
    await sql("update public.tickets set claimed_at = now() - interval '151 seconds'");
    expect((await crearColaSupabase(svc).estado()).disponibles).toBe(1);
  });
});

describe("dos lotes a la vez", () => {
  beforeEach(vaciar);

  it("no se reservan los mismos tickets (skip locked)", async () => {
    await importar(svc, Array.from({ length: 40 }, (_, i) => correo(i + 1)));
    const cola = crearColaSupabase(svc);
    const [a, b, c] = await Promise.all([cola.reclamar(10), cola.reclamar(10), cola.reclamar(10)]);
    const ids = [...a, ...b, ...c].map((t) => t.id);
    expect(ids).toHaveLength(30);
    expect(new Set(ids).size).toBe(30);
  });
});

describe("adaptador de la cola con la base real", () => {
  beforeEach(vaciar);

  it("importa, reclama y marca fallido con el calendario de reintentos", async () => {
    const cola = crearColaSupabase(svc);
    const filas = await cola.importar([
      { id: "A-1", recibidoEn: "2026-03-01T09:00:00+01:00", nombre: "A", email: "a@b.example", asunto: "S", cuerpo: "C" },
    ]);
    expect(filas).toEqual([{ idExterno: "A-1", resultado: "nuevo" }]);
    const [t] = await cola.reclamar(5);
    if (!t) throw new Error("sin reserva");
    expect(await cola.marcarFallido(t, "fallo de prueba")).toBe(true);
    // La respuesta tardía de la misma reserva ya no vale
    expect(await cola.marcarFallido(t, "otra vez")).toBe(false);
    const [f] = await sql<{ classification: string; attempts: number; next_attempt_at: Date | null }>(
      "select classification, attempts, next_attempt_at from public.tickets where external_id = 'A-1'",
    );
    expect(f).toMatchObject({ classification: "fallido", attempts: 1 });
    expect(f?.next_attempt_at).not.toBeNull();
  });

  it("el alta manual respeta el tope por minuto", async () => {
    const cola = crearColaSupabase(svc);
    const [admin] = await sql<{ id: string }>("select id from public.profiles where role = 'admin' limit 1");
    if (!admin) throw new Error("falta npm run demo:preparar");
    const alta = { nombre: "A", email: "a@b.example", asunto: "S", cuerpo: "C" };
    expect((await cola.crearManual(alta, admin.id, 1)).ok).toBe(true);
    expect(await cola.crearManual(alta, admin.id, 1)).toEqual({ ok: false, motivo: "demasiadas_altas" });
  });
});

describe("despertador", () => {
  beforeEach(async () => {
    await vaciar();
    await limpiarSecretos();
  });

  it("sin secretos en Vault no hace nada ni da error", async () => {
    await importar(svc, [correo(1)]);
    await sql("update public.tickets set created_at = now() - interval '1 hour'");
    await sql("select privado.despertar_cola()");
    const enviados = await sql<{ n: string }>("select count(*) as n from net.http_request_queue");
    expect(Number(enviados[0]?.n)).toBe(0);
  });

  it("con secretos pero sin trabajo no llama", async () => {
    const { error } = await svc.rpc("configurar_cola_automatica", {
      p_url: "https://ejemplo.invalid/api/cola",
      p_secreto: "secreto-de-prueba-que-es-largo",
    });
    expect(error).toBeNull();
    await importar(svc, [correo(1)]);
    await sql("select privado.despertar_cola()");
    const enviados = await sql<{ n: string }>("select count(*) as n from net.http_request_queue");
    expect(Number(enviados[0]?.n)).toBe(0);
    await limpiarSecretos();
  });

  it("con un pendiente antiguo y secretos, encola una llamada", async () => {
    await svc.rpc("configurar_cola_automatica", {
      p_url: "https://ejemplo.invalid/api/cola",
      p_secreto: "secreto-de-prueba-que-es-largo",
    });
    await importar(svc, [correo(1)]);
    await sql("update public.tickets set created_at = now() - interval '1 hour'");
    await sql("select privado.despertar_cola()");
    const enviados = await sql<{ n: string }>("select count(*) as n from net.http_request_queue");
    expect(Number(enviados[0]?.n)).toBeGreaterThanOrEqual(1);
    await limpiarSecretos();
  });

  it("configurar dos veces actualiza en vez de duplicar", async () => {
    for (const secreto of ["primer-secreto-de-prueba-largo", "segundo-secreto-de-prueba-largo"]) {
      await svc.rpc("configurar_cola_automatica", { p_url: "https://ejemplo.invalid/api/cola", p_secreto: secreto });
    }
    const [n] = await sql<{ n: string }>("select count(*) as n from vault.secrets where name in ('cola_url', 'cola_secreto')");
    expect(Number(n?.n)).toBe(2);
    await limpiarSecretos();
  });

  it("la tarea está programada cada 5 minutos", async () => {
    const [job] = await sql<{ schedule: string }>("select schedule from cron.job where jobname = 'despertar-cola'");
    expect(job?.schedule).toBe("*/5 * * * *");
  });

  it("un responsable no puede llamar a las funciones nuevas", async () => {
    const irene = await entrarComo("irene@nomadia.example");
    expect((await irene.rpc("estado_cola")).error).not.toBeNull();
    expect((await irene.rpc("configurar_cola_automatica", { p_url: "https://x.example", p_secreto: "s" })).error).not.toBeNull();
  });
});
