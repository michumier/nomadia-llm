import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  contarPendientesAdmin,
  leerEquipos,
  listarFallidos,
  listarRevision,
  listarTickets,
  resumenAdmin,
  revisarCategoria,
} from "../../src/adaptadores/supabase/consultas-admin";
import { SIN_FILTRO } from "../../src/nucleo/dominio/filtros-admin";
import { correo, crearClasificado, entrarComo, idDeTicket, importar, servicio, vaciar, type Cliente } from "./ayudas";

const svc = servicio();
let irene: Cliente;
let admin: Cliente;

beforeAll(async () => {
  irene = await entrarComo("irene@nomadia.example");
  admin = await entrarComo("admin@nomadia.example");
});

beforeEach(vaciar);

async function crearFallido(n: number): Promise<string> {
  await importar(svc, [correo(n)]);
  const id = await idDeTicket(correo(n).id);
  const { data } = await svc.rpc("reclamar_tickets", { p_cuantos: 1, p_ticket: id });
  const reserva = data?.[0];
  if (!reserva) throw new Error("No se pudo reservar");
  await svc.rpc("marcar_fallido", { p_ticket: id, p_claim_id: reserva.claim_id, p_error: "El modelo no respondió" });
  return id;
}

describe("consultas del admin", () => {
  it("la cola de revisión trae solo los tickets con «Revisar», la baja primero", async () => {
    await crearClasificado(svc, 1, "reservas", "alta");
    await crearClasificado(svc, 2, "tecnico", "media");
    await crearClasificado(svc, 3, "facturacion", "baja");
    const cola = await listarRevision(admin);
    expect(cola.map((t) => t.confianza)).toEqual(["baja", "media"]);
    expect(cola[0]?.responsable).toBeTruthy();
  });

  it("el responsable no ve nada ajeno: ni la cola, ni los fallidos, ni la lista", async () => {
    await crearClasificado(svc, 1, "reservas", "baja");
    await crearFallido(2);
    expect(await listarRevision(irene)).toEqual([]);
    expect(await listarFallidos(irene)).toEqual([]);
    expect(await listarTickets(irene, SIN_FILTRO)).toEqual([]);
    expect((await resumenAdmin(irene)).total).toBe(0);
    expect(await contarPendientesAdmin(irene)).toEqual({ revision: 0, sinClasificar: 0 });
    expect(await contarPendientesAdmin(admin)).toEqual({ revision: 1, sinClasificar: 1 });
  });

  it("los fallidos traen su error y el próximo reintento", async () => {
    await crearFallido(1);
    const [f] = await listarFallidos(admin);
    expect(f?.ultimoError).toBe("El modelo no respondió");
    expect(f?.proximoReintento).not.toBeNull();
  });

  it("los filtros de la lista cuadran con el resumen", async () => {
    await crearClasificado(svc, 1, "reservas");
    await crearClasificado(svc, 2, "tecnico");
    await crearFallido(3);
    expect(await listarTickets(admin, SIN_FILTRO)).toHaveLength(3);
    expect(await listarTickets(admin, { ...SIN_FILTRO, categoria: "tecnico" })).toHaveLength(1);
    expect(await listarTickets(admin, { ...SIN_FILTRO, situacion: "sin_clasificar" })).toHaveLength(1);
    expect(await listarTickets(admin, { ...SIN_FILTRO, situacion: "nuevo" })).toHaveLength(2);
    const r = await resumenAdmin(admin);
    expect(r.total).toBe(3);
    expect(r.sinClasificar).toBe(1);
  });

  it("los equipos traen el responsable de cada categoría", async () => {
    const equipos = await leerEquipos(admin);
    expect(equipos.map((e) => e.categoria)).toEqual(["reservas", "facturacion", "incidencias", "tecnico"]);
    expect(equipos.every((e) => e.responsable !== "Sin responsable")).toBe(true);
    expect(equipos.find((e) => e.categoria === "incidencias")?.responsable).toBe("Irene Salas");
  });
});

describe("revisar la categoría desde la aplicación", () => {
  it("confirmar quita «Revisar»; corregir cambia el responsable y vuelve a «Nuevo»", async () => {
    const id = await crearClasificado(svc, 1, "reservas", "baja");
    expect(await revisarCategoria(admin, id, "reservas", "reservas")).toEqual({ tipo: "aplicado", categoria: "reservas" });
    expect(await listarRevision(admin)).toEqual([]);

    const otro = await crearClasificado(svc, 2, "reservas", "media");
    expect(await revisarCategoria(admin, otro, "reservas", "incidencias")).toEqual({ tipo: "aplicado", categoria: "incidencias" });
    const [fila] = await listarTickets(admin, { ...SIN_FILTRO, categoria: "incidencias" });
    expect(fila).toMatchObject({ responsable: "Irene Salas", estado: "nuevo", revisar: false });
  });

  it("si otro admin se adelantó, no se toca nada y se dice dónde está", async () => {
    const id = await crearClasificado(svc, 1, "reservas", "baja");
    await revisarCategoria(admin, id, "reservas", "tecnico");
    expect(await revisarCategoria(admin, id, "reservas", "facturacion")).toEqual({ tipo: "conflicto", categoriaReal: "tecnico" });
  });

  it("un responsable no puede revisar, y un id inválido no llega a la base", async () => {
    const id = await crearClasificado(svc, 1, "incidencias", "baja");
    expect(await revisarCategoria(irene, id, "incidencias", "tecnico")).toEqual({ tipo: "no_admin" });
    expect(await revisarCategoria(admin, "no-es-un-id", "incidencias", "tecnico")).toEqual({ tipo: "no_encontrado" });
    expect((await listarRevision(admin))[0]?.categoria).toBe("incidencias");
  });
});
