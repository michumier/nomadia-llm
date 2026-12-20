import { beforeEach, describe, expect, it } from "vitest";
import { correo, crearClasificado, idDeTicket, importar, servicio, sql, vaciar } from "./ayudas";

const svc = servicio();

type Fila = {
  classification: string;
  attempts: number;
  next_attempt_at: Date | null;
  claim_id: string | null;
  category: string | null;
  owner_id: string | null;
  needs_review: boolean;
  last_error: string | null;
};

async function fila(externalId: string): Promise<Fila> {
  const [f] = await sql<Fila>(
    `select classification, attempts, next_attempt_at, claim_id, category, owner_id, needs_review, last_error
     from public.tickets where external_id = $1`,
    [externalId],
  );
  if (!f) throw new Error(`no existe ${externalId}`);
  return f;
}

async function reservar(n: number) {
  const { data, error } = await svc.rpc("reclamar_tickets", { p_cuantos: n });
  if (error) throw new Error(error.message);
  return data;
}

describe("importar_correos", () => {
  beforeEach(vaciar);

  it("importar dos veces el mismo archivo no duplica", async () => {
    const lote = [correo(1), correo(2)];
    expect((await importar(svc, lote)).map((r) => r.resultado)).toEqual(["nuevo", "nuevo"]);
    expect((await importar(svc, lote)).map((r) => r.resultado)).toEqual(["repetido", "repetido"]);
    const [{ n }] = await sql<{ n: string }>("select count(*) as n from public.tickets");
    expect(Number(n)).toBe(2);
  });

  it("un id repetido con contenido distinto se avisa y no se sobrescribe", async () => {
    await importar(svc, [correo(1)]);
    const resultado = await importar(svc, [correo(1, { body: "Otro cuerpo distinto" }), correo(2)]);
    expect(resultado).toEqual([
      { id_externo: "TEST-001", resultado: "distinto" },
      { id_externo: "TEST-002", resultado: "nuevo" },
    ]);
    const [guardado] = await sql<{ body: string }>("select body from public.tickets where external_id = 'TEST-001'");
    expect(guardado?.body).toBe(correo(1).body);
  });

  it("dos veces en el mismo archivo: vale el primero", async () => {
    const resultado = await importar(svc, [correo(1), correo(1, { subject: "Otro asunto" })]);
    expect(resultado.map((r) => r.resultado)).toEqual(["nuevo", "distinto"]);
  });

  it("los correos entran «pendiente», sin categoría ni responsable", async () => {
    await importar(svc, [correo(1)]);
    expect(await fila("TEST-001")).toMatchObject({ classification: "pendiente", category: null, owner_id: null });
  });

  it("cada correo nuevo deja su evento «creado», sin actor, y un repetido no añade otro", async () => {
    await importar(svc, [correo(1)]);
    await importar(svc, [correo(1)]);
    const eventos = await sql<{ type: string; actor_id: string | null }>(
      "select e.type, e.actor_id from public.ticket_events e join public.tickets t on t.id = e.ticket_id where t.external_id = 'TEST-001'",
    );
    expect(eventos).toEqual([{ type: "creado", actor_id: null }]);
  });

  it("reiniciar_demo rechaza una lista vacía y no borra nada", async () => {
    await importar(svc, [correo(1)]);
    const { error } = await svc.rpc("reiniciar_demo", { p_lista: [] });
    expect(error?.code).toBe("22023");
    const [{ n }] = await sql<{ n: string }>("select count(*) as n from public.tickets");
    expect(Number(n)).toBe(1);
  });

  it("reiniciar_demo con p_borrar_manuales también borra las altas manuales", async () => {
    await importar(svc, [correo(1)]);
    const [admin] = await sql<{ id: string }>("select id from public.profiles where role = 'admin'");
    await svc.rpc("crear_ticket_manual", {
      p_from_name: "Persona", p_from_email: "persona@agencia.example", p_subject: "Alta a mano",
      p_body: "Cuerpo", p_admin: admin?.id ?? "", p_tope_por_minuto: 5,
    });
    const { error } = await svc.rpc("reiniciar_demo", { p_lista: [correo(2)], p_borrar_manuales: true });
    expect(error).toBeNull();
    const quedan = await sql<{ source: string; external_id: string | null }>("select source, external_id from public.tickets");
    expect(quedan).toEqual([{ source: "email", external_id: "TEST-002" }]);
  });

  it("reiniciar_demo borra lo importado y no las altas manuales", async () => {
    await importar(svc, [correo(1), correo(2)]);
    const [admin] = await sql<{ id: string }>("select id from public.profiles where role = 'admin'");
    const manual = await svc.rpc("crear_ticket_manual", {
      p_from_name: "Persona", p_from_email: "persona@agencia.example", p_subject: "Alta a mano",
      p_body: "Cuerpo", p_admin: admin?.id ?? "", p_tope_por_minuto: 5,
    });
    expect(manual.error).toBeNull();

    const { data, error } = await svc.rpc("reiniciar_demo", { p_lista: [correo(3)] });
    expect(error).toBeNull();
    expect(data).toEqual([{ id_externo: "TEST-003", resultado: "nuevo" }]);
    const quedan = await sql<{ source: string }>("select source from public.tickets order by source");
    expect(quedan.map((q) => q.source)).toEqual(["email", "manual"]);
  });
});

describe("crear_ticket_manual", () => {
  beforeEach(vaciar);

  it("respeta el tope por minuto y solo lo crea un admin", async () => {
    const [admin] = await sql<{ id: string }>("select id from public.profiles where role = 'admin'");
    const [irene] = await sql<{ id: string }>("select id from public.profiles where full_name = 'Irene Salas'");
    const alta = (quien: string) =>
      svc.rpc("crear_ticket_manual", {
        p_from_name: "Persona", p_from_email: "persona@agencia.example", p_subject: "Alta",
        p_body: "Cuerpo", p_admin: quien, p_tope_por_minuto: 2,
      });
    expect((await alta(irene?.id ?? "")).error?.code).toBe("42501");
    expect((await alta(admin?.id ?? "")).error).toBeNull();
    expect((await alta(admin?.id ?? "")).error).toBeNull();
    expect((await alta(admin?.id ?? "")).error?.message).toBe("demasiadas_altas");
  });
});

describe("reclamar_tickets", () => {
  beforeEach(vaciar);

  it("dos reservas a la vez no se solapan", async () => {
    await importar(svc, Array.from({ length: 20 }, (_, i) => correo(i + 1)));
    const [a, b] = await Promise.all([reservar(10), reservar(10)]);
    const idsA = new Set(a.map((t) => t.id));
    const idsB = new Set(b.map((t) => t.id));
    expect([...idsA].filter((id) => idsB.has(id))).toEqual([]);
    expect(idsA.size + idsB.size).toBe(20);
  });

  it("no devuelve tickets ya reservados ni clasificados", async () => {
    await importar(svc, [correo(1), correo(2)]);
    await crearClasificado(svc, 3, "reservas");
    expect(await reservar(10)).toHaveLength(2);
    expect(await reservar(10)).toHaveLength(0);
  });

  it("una reserva viva no se toca; la caducada (150 s) pasa a fallido con su ronda y se reintenta a su hora", async () => {
    await importar(svc, [correo(1)]);
    await reservar(1);
    expect(await reservar(1)).toHaveLength(0);
    expect((await fila("TEST-001")).classification).toBe("procesando");

    await sql("update public.tickets set claimed_at = now() - interval '151 seconds'");
    expect(await reservar(1)).toHaveLength(0);
    const cortado = await fila("TEST-001");
    expect(cortado).toMatchObject({ classification: "fallido", attempts: 1, claim_id: null, last_error: "La clasificación se cortó" });
    const espera = ((cortado.next_attempt_at?.getTime() ?? 0) - Date.now()) / 60_000;
    expect(espera).toBeGreaterThan(4);
    expect(espera).toBeLessThanOrEqual(5);

    await sql("update public.tickets set next_attempt_at = now() - interval '1 second'");
    const [otra] = await reservar(1);
    expect(otra?.attempts).toBe(1);
  });
});

describe("guardar_clasificacion y marcar_fallido", () => {
  beforeEach(vaciar);

  const resultado = (ticket: string, claim: string, categoria: string, confianza = "alta") => ({
    p_ticket: ticket,
    p_claim_id: claim,
    p_categoria: categoria,
    p_confianza: confianza,
    p_motivo: "Motivo",
    p_resumen: "Resumen",
    p_evidencias: [],
    p_urgente: false,
    p_intento_instruccion: false,
    p_model_run: {},
  });

  it("guarda la propuesta, asigna al responsable de la tabla y deja el ticket en «Nuevo»", async () => {
    await importar(svc, [correo(1)]);
    const [reserva] = await reservar(1);
    const id = await idDeTicket("TEST-001");
    const { data, error } = await svc.rpc("guardar_clasificacion", resultado(id, reserva?.claim_id ?? "", "facturacion", "media"));
    expect(error).toBeNull();
    expect(data).toBe(true);
    const [dueño] = await sql<{ owner_id: string }>("select owner_id from public.categories where slug = 'facturacion'");
    expect(await fila("TEST-001")).toMatchObject({
      classification: "clasificado", category: "facturacion", owner_id: dueño?.owner_id, needs_review: false,
    });
  });

  it("un correo que intenta dar órdenes va a revisión aunque la confianza sea alta", async () => {
    await importar(svc, [correo(1)]);
    const [reserva] = await reservar(1);
    const id = await idDeTicket("TEST-001");
    await svc.rpc("guardar_clasificacion", { ...resultado(id, reserva?.claim_id ?? "", "tecnico"), p_intento_instruccion: true });
    expect(await fila("TEST-001")).toMatchObject({ classification: "clasificado", needs_review: true });
  });

  it("una respuesta con un claim_id viejo se ignora", async () => {
    await importar(svc, [correo(1)]);
    const [primera] = await reservar(1);
    const id = await idDeTicket("TEST-001");
    await sql("update public.tickets set claimed_at = now() - interval '200 seconds'");
    // El botón Reintentar recoge una reserva caducada: la limpieza la pasa a fallido y la reserva de nuevo
    const [segunda] = await svc.rpc("reclamar_tickets", { p_cuantos: 1, p_ticket: id }).then((r) => r.data ?? []);
    expect(segunda?.claim_id).not.toBe(primera?.claim_id);

    const tarde = await svc.rpc("guardar_clasificacion", resultado(id, primera?.claim_id ?? "", "reservas"));
    expect(tarde.data).toBe(false);
    expect(await fila("TEST-001")).toMatchObject({ classification: "procesando", category: null });

    const buena = await svc.rpc("guardar_clasificacion", resultado(id, segunda?.claim_id ?? "", "reservas"));
    expect(buena.data).toBe(true);
  });

  it("no guarda una categoría que no existe y el ticket sigue reservado", async () => {
    await importar(svc, [correo(1)]);
    const [reserva] = await reservar(1);
    const id = await idDeTicket("TEST-001");
    const { error } = await svc.rpc("guardar_clasificacion", resultado(id, reserva?.claim_id ?? "", "viajes"));
    expect(error?.code).toBe("22023");
    expect((await fila("TEST-001")).classification).toBe("procesando");
  });

  it("marcar_fallido programa el reintento: 5 min, 15 min y luego cada hora", async () => {
    await importar(svc, [correo(1)]);
    const id = await idDeTicket("TEST-001");
    const minutos = [5, 15, 60, 60];

    for (const [i, esperados] of minutos.entries()) {
      if (i > 0) await sql("update public.tickets set next_attempt_at = now() - interval '1 second'");
      const [reserva] = await reservar(1);
      const marcado = await svc.rpc("marcar_fallido", { p_ticket: id, p_claim_id: reserva?.claim_id ?? "", p_error: "NVIDIA no responde" });
      expect(marcado.data).toBe(true);
      const f = await fila("TEST-001");
      expect(f).toMatchObject({ classification: "fallido", attempts: i + 1, claim_id: null, last_error: "NVIDIA no responde" });
      const espera = ((f.next_attempt_at?.getTime() ?? 0) - Date.now()) / 60_000;
      expect(espera).toBeGreaterThan(esperados - 1);
      expect(espera).toBeLessThanOrEqual(esperados);
    }
  });

  it("un fallido no se reserva hasta que vence el reintento, pero el botón sí lo reserva", async () => {
    await importar(svc, [correo(1)]);
    const id = await idDeTicket("TEST-001");
    const [reserva] = await reservar(1);
    await svc.rpc("marcar_fallido", { p_ticket: id, p_claim_id: reserva?.claim_id ?? "", p_error: "x" });

    expect(await reservar(5)).toHaveLength(0);
    await sql("update public.tickets set next_attempt_at = now() - interval '1 second'");
    const vencido = await reservar(5);
    expect(vencido).toHaveLength(1);
    expect(vencido[0]?.attempts).toBe(1);

    await svc.rpc("marcar_fallido", { p_ticket: id, p_claim_id: vencido[0]?.claim_id ?? "", p_error: "x" });
    const manual = await svc.rpc("reclamar_tickets", { p_cuantos: 1, p_ticket: id });
    expect(manual.data).toHaveLength(1);
  });

  it("a las 24 h del primer fallo deja de insistir, y el botón empieza un ciclo nuevo", async () => {
    await importar(svc, [correo(1)]);
    const id = await idDeTicket("TEST-001");
    const [reserva] = await reservar(1);
    await svc.rpc("marcar_fallido", { p_ticket: id, p_claim_id: reserva?.claim_id ?? "", p_error: "x" });
    await sql("update public.tickets set first_failed_at = now() - interval '25 hours', next_attempt_at = now() - interval '1 second'");
    const [otra] = await reservar(1);
    await svc.rpc("marcar_fallido", { p_ticket: id, p_claim_id: otra?.claim_id ?? "", p_error: "x" });
    expect((await fila("TEST-001")).next_attempt_at).toBeNull();
    expect(await reservar(5)).toHaveLength(0);

    // Reintentar a mano, varias veces seguidas: cada vez, intentos a cero y 24 h nuevas
    for (let i = 0; i < 3; i++) {
      const manual = await svc.rpc("reclamar_tickets", { p_cuantos: 1, p_ticket: id });
      expect(manual.data?.[0]?.attempts).toBe(0);
      const antes = await sql<{ first_failed_at: Date | null }>("select first_failed_at from public.tickets");
      expect(antes[0]?.first_failed_at).toBeNull();
      await svc.rpc("marcar_fallido", { p_ticket: id, p_claim_id: manual.data?.[0]?.claim_id ?? "", p_error: "x" });
      const f = await fila("TEST-001");
      expect(f.attempts).toBe(1);
      const espera = ((f.next_attempt_at?.getTime() ?? 0) - Date.now()) / 60_000;
      expect(espera).toBeGreaterThan(4);
      expect(espera).toBeLessThanOrEqual(5);
    }
  });

  it("un fallo con claim_id viejo no toca el ticket", async () => {
    await importar(svc, [correo(1)]);
    const id = await idDeTicket("TEST-001");
    const [reserva] = await reservar(1);
    const { data } = await svc.rpc("marcar_fallido", { p_ticket: id, p_claim_id: crypto.randomUUID(), p_error: "x" });
    expect(data).toBe(false);
    expect((await fila("TEST-001")).claim_id).toBe(reserva?.claim_id);
  });
});

describe("pedir_turno", () => {
  beforeEach(vaciar);

  it("deja pasar hasta el límite y luego dice cuánto esperar", async () => {
    const respuestas = [];
    for (let i = 0; i < 3; i++) {
      respuestas.push((await svc.rpc("pedir_turno", { p_limite: 2 })).data);
    }
    expect(respuestas[0]).toBe(0);
    expect(respuestas[1]).toBe(0);
    expect(respuestas[2]).toBeGreaterThan(0);
    expect(respuestas[2]).toBeLessThanOrEqual(60);
  });

  it("varias peticiones a la vez no superan el límite", async () => {
    const todas = await Promise.all(Array.from({ length: 8 }, () => svc.rpc("pedir_turno", { p_limite: 3 })));
    expect(todas.filter((r) => r.data === 0)).toHaveLength(3);
  });
});
