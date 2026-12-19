import { beforeAll, describe, expect, it } from "vitest";
import {
  anonimo, crearClasificado, correo, entrarComo, idDeTicket, importar, servicio, sql, vaciar, type Cliente,
} from "./ayudas";

describe("permisos con sesiones reales", () => {
  let admin: Cliente;
  let irene: Cliente;
  let ticketIrene: string;
  let ticketLucia: string;

  beforeAll(async () => {
    await vaciar();
    const svc = servicio();
    ticketIrene = await crearClasificado(svc, 1, "incidencias");
    ticketLucia = await crearClasificado(svc, 2, "reservas");
    admin = await entrarComo("admin@nomadia.example");
    irene = await entrarComo("irene@nomadia.example");
  });

  it("sin sesión no se ve nada ni se puede llamar a nada", async () => {
    const anon = anonimo();
    const tickets = await anon.from("tickets").select("id");
    expect(tickets.data ?? []).toHaveLength(0);
    const eventos = await anon.from("ticket_events").select("id");
    expect(eventos.data ?? []).toHaveLength(0);
    const mover = await anon.rpc("mover_ticket", { p_ticket: ticketIrene, p_de: "nuevo", p_a: "en_curso" });
    expect(mover.error).not.toBeNull();
    const importarAnon = await anon.rpc("importar_correos", { p_lista: [correo(90)] });
    expect(importarAnon.error?.code).toBe("42501");
  });

  it("un responsable solo ve sus tickets y su historial", async () => {
    const propios = await irene.from("tickets").select("id");
    expect(propios.error).toBeNull();
    expect(propios.data?.map((t) => t.id)).toEqual([ticketIrene]);

    const ajeno = await irene.from("tickets").select("id").eq("id", ticketLucia);
    expect(ajeno.data).toEqual([]);

    const historialAjeno = await irene.from("ticket_events").select("id").eq("ticket_id", ticketLucia);
    expect(historialAjeno.data).toEqual([]);
    const historialPropio = await irene.from("ticket_events").select("id").eq("ticket_id", ticketIrene);
    expect(historialPropio.data?.length).toBeGreaterThan(0);
  });

  it("el admin ve todos los tickets", async () => {
    const todos = await admin.from("tickets").select("id");
    expect(todos.data?.map((t) => t.id).sort()).toEqual([ticketIrene, ticketLucia].sort());
  });

  it("nadie puede escribir en las tablas, ni en un ticket propio, ni el admin", async () => {
    for (const cliente of [irene, admin]) {
      const cambio = await cliente.from("tickets").update({ status: "resuelto" }).eq("id", ticketIrene);
      expect(cambio.error?.code).toBe("42501");
      const categoria = await cliente.from("tickets").update({ category: "reservas" }).eq("id", ticketIrene);
      expect(categoria.error?.code).toBe("42501");
      const borrado = await cliente.from("tickets").delete().eq("id", ticketIrene);
      expect(borrado.error?.code).toBe("42501");
      const evento = await cliente
        .from("ticket_events")
        .insert({ ticket_id: ticketIrene, type: "estado", to_value: "resuelto" });
      expect(evento.error?.code).toBe("42501");
    }
    const [fila] = await sql<{ status: string }>("select status from public.tickets where id = $1", [ticketIrene]);
    expect(fila?.status).toBe("nuevo");
  });

  it("un responsable no puede cambiar su rol ni el de otro", async () => {
    const yo = await irene.from("profiles").update({ role: "admin" }).eq("full_name", "Irene Salas");
    expect(yo.error?.code).toBe("42501");
    const categoria = await irene.from("categories").update({ name: "Otro nombre" }).eq("slug", "reservas");
    expect(categoria.error?.code).toBe("42501");
    const [perfil] = await sql<{ role: string }>("select role from public.profiles where full_name = 'Irene Salas'");
    expect(perfil?.role).toBe("responsable");
  });

  it("las funciones del servidor están denegadas a quien tiene sesión", async () => {
    const intentos = await Promise.all([
      irene.rpc("importar_correos", { p_lista: [correo(91)] }),
      irene.rpc("reclamar_tickets", { p_cuantos: 5 }),
      irene.rpc("reiniciar_demo", { p_lista: [correo(92)] }),
      irene.rpc("pedir_turno", { p_limite: 30 }),
      irene.rpc("marcar_fallido", { p_ticket: ticketIrene, p_claim_id: ticketIrene, p_error: "x" }),
      irene.rpc("preparar_demo", { p_perfiles: [], p_categorias: [] }),
      admin.rpc("reiniciar_demo", { p_lista: [correo(92)] }),
      admin.rpc("reclamar_tickets", { p_cuantos: 5 }),
      ...[irene, admin].flatMap((cliente) => [
        cliente.rpc("guardar_clasificacion", {
          p_ticket: ticketIrene, p_claim_id: ticketIrene, p_categoria: "reservas", p_confianza: "alta",
          p_motivo: "x", p_resumen: "x", p_evidencias: [], p_urgente: false,
          p_intento_instruccion: false, p_model_run: {},
        }),
        cliente.rpc("crear_ticket_manual", {
          p_from_name: "Persona", p_from_email: "persona@agencia.example", p_subject: "Alta",
          p_body: "Cuerpo", p_admin: ticketIrene, p_tope_por_minuto: 5,
        }),
      ]),
    ]);
    for (const intento of intentos) {
      expect(intento.error?.code).toBe("42501");
    }
    const [{ n }] = await sql<{ n: string }>("select count(*) as n from public.tickets");
    expect(Number(n)).toBe(2);
  });

  it("el ayudante de RLS no se puede llamar por la API", async () => {
    const llamada = await irene.schema("privado" as never).rpc("es_admin" as never);
    expect(llamada.error).not.toBeNull();
    const enPublic = await irene.rpc("es_admin" as never);
    expect(enPublic.error).not.toBeNull();
  });

  it("una cuenta sin perfil no ve ningún ticket", async () => {
    const svc = servicio();
    const email = "sin-perfil@nomadia.example";
    const password = "prueba-sin-perfil";
    const { data, error } = await svc.auth.admin.createUser({ email, password, email_confirm: true });
    expect(error).toBeNull();
    try {
      const cliente = await entrarComo(email, password);
      const vistos = await cliente.from("tickets").select("id");
      expect(vistos.data).toEqual([]);
    } finally {
      if (data.user) await svc.auth.admin.deleteUser(data.user.id);
    }
  });

  it("el registro público está desactivado", async () => {
    const { error } = await anonimo().auth.signUp({ email: "nuevo@nomadia.example", password: "prueba-registro" });
    expect(error).not.toBeNull();
  });

  it("los ids importados son únicos aunque lleguen dos veces", async () => {
    await importar(servicio(), [correo(1)]);
    expect(await idDeTicket(correo(1).id)).toBe(ticketIrene);
  });
});
