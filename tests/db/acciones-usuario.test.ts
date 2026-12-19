import { beforeEach, describe, expect, it } from "vitest";
import { crearClasificado, entrarComo, servicio, sql, vaciar, type Cliente } from "./ayudas";

type Fila = {
  status: string | null;
  category: string | null;
  model_category: string | null;
  owner_id: string | null;
  needs_review: boolean;
};

async function ticket(id: string): Promise<Fila> {
  const [fila] = await sql<Fila>(
    "select status, category, model_category, owner_id, needs_review from public.tickets where id = $1",
    [id],
  );
  if (!fila) throw new Error("ticket inexistente");
  return fila;
}

async function responsableDe(slug: string): Promise<string> {
  const [fila] = await sql<{ owner_id: string }>("select owner_id from public.categories where slug = $1", [slug]);
  if (!fila) throw new Error("categoría inexistente");
  return fila.owner_id;
}

describe("mover_ticket y revisar_categoria", () => {
  let admin: Cliente;
  let irene: Cliente;
  let lucia: Cliente;
  let ticketIrene: string;

  beforeEach(async () => {
    await vaciar();
    ticketIrene = await crearClasificado(servicio(), 1, "incidencias", "media");
    admin = await entrarComo("admin@nomadia.example");
    irene = await entrarComo("irene@nomadia.example");
    lucia = await entrarComo("lucia@nomadia.example");
  });

  it("el responsable mueve su ticket y queda en el historial con su nombre", async () => {
    const { data, error } = await irene.rpc("mover_ticket", { p_ticket: ticketIrene, p_de: "nuevo", p_a: "en_curso" });
    expect(error).toBeNull();
    expect(data).toEqual([{ movido: true, estado: "en_curso" }]);
    expect((await ticket(ticketIrene)).status).toBe("en_curso");

    const eventos = await sql<{ type: string; from_value: string; to_value: string; actor: string }>(
      `select e.type, e.from_value, e.to_value, p.full_name as actor
       from public.ticket_events e left join public.profiles p on p.id = e.actor_id
       where e.ticket_id = $1 and e.type = 'estado'`,
      [ticketIrene],
    );
    expect(eventos).toEqual([{ type: "estado", from_value: "nuevo", to_value: "en_curso", actor: "Irene Salas" }]);
  });

  it("un ticket ajeno responde «no encontrado» y no cambia", async () => {
    const { error } = await lucia.rpc("mover_ticket", { p_ticket: ticketIrene, p_de: "nuevo", p_a: "resuelto" });
    expect(error?.code).toBe("P0002");
    expect((await ticket(ticketIrene)).status).toBe("nuevo");
  });

  it("un ticket que no existe responde igual que uno ajeno", async () => {
    const { error } = await lucia.rpc("mover_ticket", {
      p_ticket: "00000000-0000-0000-0000-000000000000",
      p_de: "nuevo",
      p_a: "resuelto",
    });
    expect(error?.code).toBe("P0002");
  });

  it("el admin también mueve cualquier ticket", async () => {
    const { data, error } = await admin.rpc("mover_ticket", { p_ticket: ticketIrene, p_de: "nuevo", p_a: "resuelto" });
    expect(error).toBeNull();
    expect(data?.[0]?.movido).toBe(true);
    expect((await ticket(ticketIrene)).status).toBe("resuelto");
  });

  it("si el origen ya no coincide no mueve y dice dónde está ahora", async () => {
    await irene.rpc("mover_ticket", { p_ticket: ticketIrene, p_de: "nuevo", p_a: "en_curso" });
    const { data, error } = await admin.rpc("mover_ticket", { p_ticket: ticketIrene, p_de: "nuevo", p_a: "resuelto" });
    expect(error).toBeNull();
    expect(data).toEqual([{ movido: false, estado: "en_curso" }]);
    expect((await ticket(ticketIrene)).status).toBe("en_curso");
  });

  it("rechaza estados nulos", async () => {
    const sinOrigen = await irene.rpc("mover_ticket", { p_ticket: ticketIrene, p_de: null as never, p_a: "en_curso" });
    expect(sinOrigen.error?.code).toBe("22023");
    const sinDestino = await irene.rpc("mover_ticket", { p_ticket: ticketIrene, p_de: "nuevo", p_a: null as never });
    expect(sinDestino.error?.code).toBe("22023");
    expect((await ticket(ticketIrene)).status).toBe("nuevo");
  });

  it("rechaza estados inventados", async () => {
    const { error } = await irene.rpc("mover_ticket", { p_ticket: ticketIrene, p_de: "nuevo", p_a: "hackeado" });
    expect(error?.code).toBe("22023");
  });

  it("un responsable no puede revisar la categoría", async () => {
    const { error } = await irene.rpc("revisar_categoria", { p_ticket: ticketIrene, p_de: "incidencias", p_categoria: "reservas" });
    expect(error?.code).toBe("42501");
    expect((await ticket(ticketIrene)).category).toBe("incidencias");
  });

  it("corregir cambia categoría y responsable, vuelve a «Nuevo», guarda historial y conserva la propuesta del modelo", async () => {
    await irene.rpc("mover_ticket", { p_ticket: ticketIrene, p_de: "nuevo", p_a: "en_curso" });
    const { data, error } = await admin.rpc("revisar_categoria", { p_ticket: ticketIrene, p_de: "incidencias", p_categoria: "reservas" });
    expect(error).toBeNull();
    expect(data).toEqual([{ aplicado: true, categoria: "reservas" }]);

    const fila = await ticket(ticketIrene);
    expect(fila).toMatchObject({
      category: "reservas",
      model_category: "incidencias",
      status: "nuevo",
      needs_review: false,
    });
    expect(fila.owner_id).toBe(await responsableDe("reservas"));

    const eventos = await sql<{ type: string; from_value: string; to_value: string }>(
      "select type, from_value, to_value from public.ticket_events where ticket_id = $1 and type in ('categoria','estado') order by id",
      [ticketIrene],
    );
    expect(eventos).toEqual([
      { type: "estado", from_value: "nuevo", to_value: "en_curso" },
      { type: "categoria", from_value: "incidencias", to_value: "reservas" },
      { type: "estado", from_value: "en_curso", to_value: "nuevo" },
    ]);

    // El responsable anterior deja de verlo y el nuevo lo ve
    expect((await irene.from("tickets").select("id")).data).toEqual([]);
    expect((await lucia.from("tickets").select("id")).data).toEqual([{ id: ticketIrene }]);
  });

  it("confirmar la misma categoría solo quita «Revisar»", async () => {
    expect((await ticket(ticketIrene)).needs_review).toBe(true);
    const { data, error } = await admin.rpc("revisar_categoria", { p_ticket: ticketIrene, p_de: "incidencias", p_categoria: "incidencias" });
    expect(error).toBeNull();
    expect(data).toEqual([{ aplicado: true, categoria: "incidencias" }]);
    const fila = await ticket(ticketIrene);
    expect(fila).toMatchObject({ category: "incidencias", status: "nuevo", needs_review: false });
    const [{ n }] = await sql<{ n: string }>(
      "select count(*) as n from public.ticket_events where ticket_id = $1 and type = 'categoria_confirmada'",
      [ticketIrene],
    );
    expect(Number(n)).toBe(1);
  });

  it("confirmar dos veces no apunta un segundo evento", async () => {
    const confirmar = () =>
      admin.rpc("revisar_categoria", { p_ticket: ticketIrene, p_de: "incidencias", p_categoria: "incidencias" });
    expect((await confirmar()).data).toEqual([{ aplicado: true, categoria: "incidencias" }]);
    expect((await confirmar()).data).toEqual([{ aplicado: true, categoria: "incidencias" }]);
    const [{ n }] = await sql<{ n: string }>(
      "select count(*) as n from public.ticket_events where ticket_id = $1 and type = 'categoria_confirmada'",
      [ticketIrene],
    );
    expect(Number(n)).toBe(1);
  });

  it("si otro admin ya cambió la categoría, no se pisa y se devuelve la actual", async () => {
    const primero = await admin.rpc("revisar_categoria", {
      p_ticket: ticketIrene, p_de: "incidencias", p_categoria: "reservas",
    });
    expect(primero.data).toEqual([{ aplicado: true, categoria: "reservas" }]);

    // El segundo admin decidía sobre lo que veía antes: «incidencias»
    const segundo = await admin.rpc("revisar_categoria", {
      p_ticket: ticketIrene, p_de: "incidencias", p_categoria: "tecnico",
    });
    expect(segundo.error).toBeNull();
    expect(segundo.data).toEqual([{ aplicado: false, categoria: "reservas" }]);
    expect((await ticket(ticketIrene)).category).toBe("reservas");
    const [{ n }] = await sql<{ n: string }>(
      "select count(*) as n from public.ticket_events where ticket_id = $1 and type = 'categoria'",
      [ticketIrene],
    );
    expect(Number(n)).toBe(1);
  });

  it("rechaza una categoría que no existe", async () => {
    const { error } = await admin.rpc("revisar_categoria", { p_ticket: ticketIrene, p_de: "incidencias", p_categoria: "viajes" });
    expect(error?.code).toBe("22023");
  });
});
