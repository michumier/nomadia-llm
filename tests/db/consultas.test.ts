import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { leerCarta, listarTarjetas, moverTicket } from "../../src/adaptadores/supabase/consultas";
import { crearClasificado, entrarComo, servicio, vaciar, type Cliente } from "./ayudas";

const svc = servicio();
let irene: Cliente;
let lucia: Cliente;
let admin: Cliente;

beforeAll(async () => {
  irene = await entrarComo("irene@nomadia.example");
  lucia = await entrarComo("lucia@nomadia.example");
  admin = await entrarComo("admin@nomadia.example");
});

beforeEach(vaciar);

describe("lecturas del tablero y la carta", () => {
  it("cada responsable recibe solo sus tarjetas, y el admin todas", async () => {
    await crearClasificado(svc, 1, "incidencias");
    await crearClasificado(svc, 2, "reservas");
    await crearClasificado(svc, 3, "incidencias");
    expect((await listarTarjetas(irene)).map((t) => t.categoria)).toEqual(["incidencias", "incidencias"]);
    expect(await listarTarjetas(lucia)).toHaveLength(1);
    expect(await listarTarjetas(admin)).toHaveLength(3);
    expect(await listarTarjetas(admin, { categoria: "reservas" })).toHaveLength(1);
  });

  it("un ticket ajeno, uno inexistente y un id mal formado dan lo mismo: null", async () => {
    const ajeno = await crearClasificado(svc, 1, "reservas");
    expect(await leerCarta(irene, ajeno)).toBeNull();
    expect(await leerCarta(irene, "00000000-0000-4000-8000-000000000000")).toBeNull();
    expect(await leerCarta(irene, "no-es-un-id")).toBeNull();
  });

  it("la carta trae el historial con el nombre de quien movió el ticket", async () => {
    const propio = await crearClasificado(svc, 1, "incidencias");
    const resultado = await moverTicket(irene, propio, "nuevo", "en_curso");
    expect(resultado).toEqual({ tipo: "movido", estado: "en_curso" });
    const carta = await leerCarta(irene, propio);
    expect(carta?.estado).toBe("en_curso");
    expect(carta?.historial[0]).toMatchObject({ tipo: "estado", autor: "Irene Salas", de: "nuevo", a: "en_curso" });
    expect(carta?.historial.at(-1)).toMatchObject({ tipo: "creado", autor: null });
  });

  it("mover con el estado que ya no es el real avisa del conflicto y no cambia nada; uno ajeno no se encuentra", async () => {
    const propio = await crearClasificado(svc, 1, "incidencias");
    await moverTicket(irene, propio, "nuevo", "resuelto");
    expect(await moverTicket(irene, propio, "nuevo", "en_curso")).toEqual({ tipo: "conflicto", estadoReal: "resuelto" });
    expect(await moverTicket(lucia, propio, "resuelto", "nuevo")).toEqual({ tipo: "no_encontrado" });
  });
});
