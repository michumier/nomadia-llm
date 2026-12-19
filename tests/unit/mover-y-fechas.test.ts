import { describe, expect, it } from "vitest";
import { fechaHora, saludo } from "@/nucleo/dominio/fechas";
import { describirEvento } from "@/nucleo/dominio/historial";
import { avisoDeMover, interpretarRespuestaMover } from "@/nucleo/dominio/mover";

describe("interpretarRespuestaMover", () => {
  it("movido, y conflicto con el estado real", () => {
    expect(interpretarRespuestaMover([{ movido: true, estado: "en_curso" }], null)).toEqual({
      tipo: "movido",
      estado: "en_curso",
    });
    expect(interpretarRespuestaMover([{ movido: false, estado: "resuelto" }], null)).toEqual({
      tipo: "conflicto",
      estadoReal: "resuelto",
    });
  });

  it("traduce los errores de la base sin distinguir más de lo debido", () => {
    expect(interpretarRespuestaMover(null, { code: "P0002", message: "no_encontrado" }).tipo).toBe("no_encontrado");
    expect(interpretarRespuestaMover(null, { code: "42501", message: "sin_sesion" }).tipo).toBe("sin_sesion");
    expect(interpretarRespuestaMover(null, { message: "fallo de red" }).tipo).toBe("error");
  });

  it("una respuesta vacía o con un estado desconocido es un error, no un éxito", () => {
    expect(interpretarRespuestaMover([], null).tipo).toBe("error");
    expect(interpretarRespuestaMover([{ movido: true, estado: "archivado" }], null).tipo).toBe("error");
  });

  it("los avisos dicen dónde ha quedado la tarjeta, y solo ofrecen deshacer si se movió", () => {
    expect(avisoDeMover({ tipo: "conflicto", estadoReal: "en_curso" }, "resuelto")).toMatchObject({
      texto: expect.stringContaining("En curso"),
      deshacer: false,
    });
    expect(avisoDeMover({ tipo: "movido", estado: "resuelto" }, "resuelto").deshacer).toBe(true);
    expect(avisoDeMover({ tipo: "no_encontrado" }, "nuevo").texto).toContain("ya no está en tu tablero");
  });
});

describe("fechas e historial", () => {
  it("formatea en hora de Madrid, con horario de verano e invierno", () => {
    expect(fechaHora("2026-07-01T10:00:00Z")).toContain("12:00");
    expect(fechaHora("2026-12-19T10:00:00Z")).toContain("11:00");
    expect(fechaHora("no es una fecha")).toBe("Fecha desconocida");
  });

  it("el saludo depende de la hora de Madrid", () => {
    expect(saludo(new Date("2026-12-19T08:00:00Z"))).toBe("Buenos días");
    expect(saludo(new Date("2026-12-19T15:00:00Z"))).toBe("Buenas tardes");
    expect(saludo(new Date("2026-12-19T23:30:00Z"))).toBe("Buenas noches");
  });

  it("describe cada evento con su autor", () => {
    const base = { id: 1, de: null, a: null, fecha: "2026-12-19T10:00:00Z" } as const;
    expect(describirEvento({ ...base, tipo: "estado", de: "nuevo", a: "en_curso", autor: "Irene Salas" })).toEqual({
      quien: "Irene Salas",
      que: "Lo movió de Nuevo a En curso.",
    });
    expect(describirEvento({ ...base, tipo: "clasificado", a: "incidencias", autor: null }).quien).toBe("Clasificador");
    expect(describirEvento({ ...base, tipo: "creado", autor: null }).quien).toBe("Sistema");
  });
});
