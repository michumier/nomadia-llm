import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { procesarCola, procesarLote } from "@/nucleo/casos/procesar-lote";
import { DURACION_MAXIMA_FUNCION_S, PRESUPUESTO_LOTE_MS, RESERVA_CADUCA_S } from "@/nucleo/dominio/cola";
import { fallo, modeloFalso, ok, respuesta, turnosContados, type Guion } from "../clasificador/ayudas";
import { colaEnMemoria, entrante } from "./ayudas";

function dependencias(cola = colaEnMemoria(), guion: Guion = () => ok(respuesta())) {
  return { cola, modelo: modeloFalso(guion), turnos: turnosContados() };
}

async function conPendientes(n: number, guion?: Guion) {
  const d = dependencias(colaEnMemoria(), guion);
  await d.cola.importar(Array.from({ length: n }, (_, i) => entrante(i + 1)));
  return d;
}

describe("tiempos", () => {
  it("el lote acaba antes que la función, y la reserva caduca después de la función", () => {
    expect(PRESUPUESTO_LOTE_MS).toBeLessThan(DURACION_MAXIMA_FUNCION_S * 1000);
    expect(DURACION_MAXIMA_FUNCION_S).toBeLessThan(RESERVA_CADUCA_S);
  });
});

describe("procesarLote", () => {
  it("reserva, clasifica y guarda un lote", async () => {
    const d = await conPendientes(7);
    const r = await procesarLote(d, { tamaño: 5 });
    expect(r).toMatchObject({ reclamados: 5, clasificados: 5, fallidos: 0, sinCerrar: 0 });
    expect(d.cola.filas.filter((f) => f.estado === "clasificado")).toHaveLength(5);
    expect(d.cola.filas.filter((f) => f.estado === "pendiente")).toHaveLength(2);
  });

  it("si uno falla, los demás se cierran igualmente y ninguno se pierde", async () => {
    const d = await conPendientes(5, (p) => (p.entrada.includes("número 3.") ? fallo("sin_respuesta") : ok(respuesta())));
    const r = await procesarLote(d);
    expect(r).toMatchObject({ reclamados: 5, clasificados: 4, fallidos: 1 });
    const malo = d.cola.filas.find((f) => f.externo === "T-003");
    expect(malo).toMatchObject({ estado: "fallido", error: "El modelo no respondió" });
    expect(d.cola.filas.some((f) => f.estado === "procesando")).toBe(false);
  });

  it("si la base falla al guardar, el ticket se deja «fallido» y el resto sigue", async () => {
    const d = await conPendientes(3);
    d.cola.fallarGuardar = 1;
    const r = await procesarLote(d);
    expect(r).toMatchObject({ reclamados: 3, clasificados: 2, fallidos: 1 });
    expect(d.cola.filas.filter((f) => f.estado === "procesando")).toEqual([]);
  });

  it("dos lotes a la vez no clasifican ningún ticket dos veces", async () => {
    const d = await conPendientes(10);
    const [a, b] = await Promise.all([procesarLote(d), procesarLote(d)]);
    expect(a.reclamados + b.reclamados).toBe(10);
    expect(d.cola.guardados).toHaveLength(10);
    expect(d.modelo.peticiones).toHaveLength(10);
  });

  it("una respuesta tardía de una reserva que ya no es suya se ignora", async () => {
    const d = await conPendientes(1);
    const [t] = await d.cola.reclamar(1);
    if (!t) throw new Error("sin ticket");
    const fila = d.cola.filas[0];
    if (fila) fila.reserva = "otra-reserva";
    expect(await d.cola.marcarFallido(t, "tarde")).toBe(false);
  });

  it("Reintentar: un «sin clasificar» se reserva por id y se clasifica", async () => {
    const d = await conPendientes(1, () => fallo("sin_respuesta"));
    await procesarLote(d);
    expect(d.cola.filas[0]?.estado).toBe("fallido");
    const r = await procesarLote(dependencias(d.cola), { ticket: "T-001", tamaño: 1 });
    expect(r).toMatchObject({ reclamados: 1, clasificados: 1 });
    expect(d.cola.filas[0]?.estado).toBe("clasificado");
  });

  it("Reintentar un ticket ya clasificado no hace nada", async () => {
    const d = await conPendientes(1);
    await procesarLote(d);
    const r = await procesarLote(d, { ticket: "T-001", tamaño: 1 });
    expect(r.reclamados).toBe(0);
    expect(d.cola.guardados).toHaveLength(1);
  });
});


describe("procesarCola", () => {
  it("encadena lotes hasta vaciar la cola", async () => {
    const d = await conPendientes(12);
    const r = await procesarCola(d, { duracionMs: PRESUPUESTO_LOTE_MS });
    expect(r).toMatchObject({ clasificados: 12, lotes: 3, motivo: "terminado" });
  });

  it("con el modelo caído para al primer lote en vez de insistir", async () => {
    const d = await conPendientes(30, () => fallo("sin_respuesta"));
    const r = await procesarCola(d, { duracionMs: PRESUPUESTO_LOTE_MS });
    expect(r.motivo).toBe("modelo_caido");
    expect(r.lotes).toBe(1);
    // Los no probados siguen «pendiente» para el siguiente despertar
    expect(d.cola.filas.filter((f) => f.estado === "pendiente")).toHaveLength(25);
  });

  it("sin nada que reservar, no espera", async () => {
    const r = await procesarCola(dependencias(), { duracionMs: PRESUPUESTO_LOTE_MS });
    expect(r).toMatchObject({ reclamados: 0, lotes: 1, motivo: "terminado" });
  });
});

describe("maxDuration de las rutas", () => {
  it.each(["src/app/api/clasificar/route.ts", "src/app/api/cola/route.ts", "src/app/(app)/admin/nuevo/page.tsx"])(
    "%s vale lo mismo que DURACION_MAXIMA_FUNCION_S",
    (ruta) => {
      const m = /export const maxDuration = (\d+);/.exec(readFileSync(ruta, "utf8"));
      expect(Number(m?.[1])).toBe(DURACION_MAXIMA_FUNCION_S);
    },
  );
});
