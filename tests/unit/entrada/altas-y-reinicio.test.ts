import { describe, expect, it } from "vitest";
import { crearTicketManual } from "@/nucleo/casos/crear-ticket";
import { reiniciarDemo } from "@/nucleo/casos/reiniciar-demo";
import { TOPES_POR_DEFECTO } from "@/nucleo/dominio/limites";
import { fallo, modeloFalso, ok, respuesta, turnosContados } from "../clasificador/ayudas";
import { archivo, colaEnMemoria, crudo, entrante } from "./ayudas";

const limites = TOPES_POR_DEFECTO.importacion;
const alta = { nombre: "Ana", email: "ana@agencia.example", asunto: "Duda", cuerpo: "¿Cómo cambio una reserva?" };
const opcionesAlta = { limites, topePorMinuto: 5 };

describe("crearTicketManual", () => {
  it("crea un ticket «pendiente» sin categoría", async () => {
    const cola = colaEnMemoria();
    const r = await crearTicketManual({ cola }, alta, "admin-1", opcionesAlta);
    expect(r.ok).toBe(true);
    expect(cola.filas[0]).toMatchObject({ origen: "manual", estado: "pendiente", categoria: null });
  });

  it("una «categoria» enviada en el formulario no llega a la cola", async () => {
    const cola = colaEnMemoria();
    await crearTicketManual({ cola }, { ...alta, categoria: "facturacion" }, "admin-1", opcionesAlta);
    expect(JSON.stringify(cola.filas)).not.toContain("facturacion");
  });

  it("valida cada campo", async () => {
    const cola = colaEnMemoria();
    const r = await crearTicketManual({ cola }, { nombre: " ", email: "x", asunto: "", cuerpo: "y".repeat(30_000) }, "admin-1", opcionesAlta);
    if (r.ok || r.motivo !== "invalido") throw new Error("esperaba inválido");
    expect(Object.keys(r.errores).sort()).toEqual(["asunto", "cuerpo", "email", "nombre"]);
    expect(cola.filas).toEqual([]);
  });

  it("respeta el tope por minuto", async () => {
    const cola = colaEnMemoria();
    await crearTicketManual({ cola }, alta, "admin-1", opcionesAlta);
    await crearTicketManual({ cola }, alta, "admin-1", opcionesAlta);
    expect(await crearTicketManual({ cola }, alta, "admin-1", opcionesAlta)).toEqual({ ok: false, motivo: "demasiadas_altas" });
  });
});

describe("reiniciarDemo", () => {
  const texto = archivo([crudo(1), crudo(2)]);

  it("con el modelo caído no borra nada", async () => {
    const cola = colaEnMemoria();
    await cola.importar([entrante(9)]);
    const modelo = modeloFalso(() => fallo("sin_respuesta"));
    const r = await reiniciarDemo({ cola, modelo, turnos: turnosContados() }, texto, { borrarManuales: false, limites });
    expect(r).toMatchObject({ ok: false, motivo: "modelo_no_responde" });
    expect(cola.reinicios).toEqual([]);
    expect(cola.filas.map((f) => f.externo)).toEqual(["T-009"]);
  });

  it("si solo responde el de reserva, también vale", async () => {
    const cola = colaEnMemoria();
    const modelo = modeloFalso((p) => (p.rol === "principal" ? fallo("tiempo_agotado") : ok(respuesta())));
    const r = await reiniciarDemo({ cola, modelo, turnos: turnosContados() }, texto, { borrarManuales: false, limites });
    expect(r.ok).toBe(true);
  });

  it("sin turno lo dice y no culpa al modelo", async () => {
    const cola = colaEnMemoria();
    const modelo = modeloFalso(() => ok(respuesta()));
    const turnos = { esperarTurno: async () => false };
    const r = await reiniciarDemo({ cola, modelo, turnos }, texto, { borrarManuales: false, limites });
    expect(r).toMatchObject({ ok: false, motivo: "sin_turno" });
    expect(cola.reinicios).toEqual([]);
  });

  it("con el modelo vivo reinicia y pasa la casilla de las altas manuales", async () => {
    const cola = colaEnMemoria();
    const modelo = modeloFalso(() => ok(respuesta()));
    const r = await reiniciarDemo({ cola, modelo, turnos: turnosContados() }, texto, { borrarManuales: true, limites });
    expect(r).toMatchObject({ ok: true, resumen: { nuevos: 2 } });
    expect(cola.reinicios).toEqual([{ borrarManuales: true }]);
  });

  it("un archivo por defecto con errores no borra nada ni llama al modelo", async () => {
    const cola = colaEnMemoria();
    const modelo = modeloFalso(() => ok(respuesta()));
    const r = await reiniciarDemo({ cola, modelo, turnos: turnosContados() }, archivo([crudo(1), { id: "X" }]), { borrarManuales: false, limites });
    expect(r).toMatchObject({ ok: false, motivo: "archivo_invalido" });
    expect(modelo.peticiones).toEqual([]);
  });
});
