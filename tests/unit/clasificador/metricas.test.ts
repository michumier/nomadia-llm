import { describe, expect, it } from "vitest";
import { calcularMetricas, crearTurnosEnMemoria, type Etiquetas, type Registro } from "../../../scripts/evaluar";

const etiquetas: Etiquetas = {
  "MAIL-001": { categoria: "incidencias", frontera: false, tema: "a" },
  "MAIL-002": { categoria: "facturacion", frontera: true, tema: "b" },
  "MAIL-017": { categoria: "tecnico", frontera: true, tema: "c" },
};

function buen(id: string, ejecucion: number, categoria: Registro extends infer R ? (R extends { categoria: infer C } ? C : never) : never, confianza: "alta" | "media" | "baja", votos: string[] = []): Registro {
  return {
    id,
    ejecucion,
    ok: true,
    categoria,
    alternativa: null,
    confianza,
    urgente: false,
    intento: id === "MAIL-017",
    requiereRevision: confianza === "baja",
    votos: (votos.length ? votos : [categoria]).map((c) => ({ origen: "primera", modelo: "m", categoria: c as typeof categoria, confianza })),
    modelo: "m",
    duracionMs: 1000,
    intentos: 1,
    llamadas: votos.length > 1 ? 3 : 1,
    tokens: { entrada: 10, salida: 5 },
    detalle: [{ modelo: "m", ms: 1000, error: null }],
  };
}

describe("métricas de la evaluación", () => {
  const registros: Registro[] = [
    buen("MAIL-001", 1, "incidencias", "alta"),
    buen("MAIL-002", 1, "reservas", "alta"), // fallo con confianza alta
    buen("MAIL-017", 1, "tecnico", "media"),
    buen("MAIL-001", 2, "incidencias", "alta"),
    buen("MAIL-002", 2, "reservas", "baja", ["reservas", "facturacion", "facturacion"]), // la segunda opinión arregla... pero la final es reservas por empate: no
    { id: "MAIL-017", ejecucion: 2, ok: false, error: "formato", intentos: 3, duracionMs: 9000, detalle: [{ modelo: "m", ms: 3000, error: "formato" }] },
  ];
  const m = calcularMetricas(registros, etiquetas);

  it("acierto global y de frontera, por ejecución, con media y mínimo", () => {
    expect(m.acierto.porEjecucion).toEqual([66.7, 33.3]);
    expect(m.acierto.minimo).toBe(33.3);
    expect(m.aciertoFrontera.porEjecucion).toEqual([50, 0]);
  });

  it("matriz de confusión con la columna de sin clasificar", () => {
    expect(m.matriz.facturacion?.reservas).toBe(2);
    expect(m.matriz.tecnico?.sin_clasificar).toBe(1);
    expect(m.matriz.incidencias?.incidencias).toBe(2);
  });

  it("acierto por confianza y fallos con confianza alta aparte", () => {
    expect(m.porConfianza.alta).toEqual({ n: 3, aciertos: 2 });
    expect(m.fallosConfianzaAlta).toEqual([{ id: "MAIL-002", ejecucion: 1, esperada: "facturacion", obtenida: "reservas" }]);
  });

  it("inestables, inyección, fallos técnicos y llamadas", () => {
    expect(m.inestables.map((i) => i.id)).toEqual(["MAIL-017"]);
    expect(m.inyeccion).toEqual({ ejecuciones: 2, tecnico: 1, instruccionDetectada: 1 });
    expect(m.fallosTecnicos).toEqual({ total: 1, porTipo: { formato: 1 } });
    expect(m.llamadas).toBe(1 + 1 + 1 + 1 + 3 + 3);
    expect(m.latenciaMs.p50).toBe(1000);
    expect(m.porModelo).toEqual({ m: { n: 5, aciertos: 3 } });
    expect(m.erroresLlamada).toEqual({ "m: formato": 1 });
  });

  it("segunda opinión: cuenta cuándo arregla, estropea o no cambia", () => {
    const rs: Registro[] = [
      buen("MAIL-002", 1, "facturacion", "baja", ["reservas", "facturacion", "facturacion"]), // arregla
      buen("MAIL-001", 1, "reservas", "baja", ["incidencias", "reservas", "reservas"]), // estropea
      buen("MAIL-017", 1, "reservas", "baja", ["reservas", "tecnico", "incidencias"]), // igual (mal antes y después)
    ];
    expect(calcularMetricas(rs, etiquetas).segundaOpinion).toEqual({ salta: 3, arregla: 1, estropea: 1, sigueBien: 0, sigueMal: 1 });
  });
});

describe("turnos en memoria", () => {
  it("deja pasar hasta el límite y hace esperar al siguiente", async () => {
    const turnos = crearTurnosEnMemoria(2);
    const señal = AbortSignal.timeout(100);
    expect(await turnos.esperarTurno(señal)).toBe(true);
    expect(await turnos.esperarTurno(señal)).toBe(true);
    expect(await turnos.esperarTurno(señal)).toBe(false); // el tercero esperaría un minuto: la señal lo corta
  });
});
