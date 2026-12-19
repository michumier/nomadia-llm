import { describe, expect, it } from "vitest";
import {
  MAX_ESPERAS_SEGUIDAS,
  MAX_LOTES_FALLIDOS,
  SEGUIMIENTO_INICIAL,
  siguientePaso,
  type EstadoCola,
  type ResumenLote,
} from "@/nucleo/dominio/cola";

const estado = (cambios: Partial<EstadoCola> = {}): EstadoCola => ({
  total: 10,
  clasificados: 4,
  pendientes: 6,
  procesando: 0,
  fallidos: 0,
  reintentoProgramado: 0,
  disponibles: 6,
  ...cambios,
});
const lote = (cambios: Partial<ResumenLote> = {}): ResumenLote => ({ reclamados: 5, clasificados: 5, fallidos: 0, sinCerrar: 0, ...cambios });

describe("siguientePaso", () => {
  it("sigue mientras quede trabajo", () => {
    expect(siguientePaso(SEGUIMIENTO_INICIAL, lote(), estado())).toMatchObject({ seguir: true, esperarMs: 0 });
  });

  it("termina cuando no queda nada disponible ni en curso", () => {
    expect(siguientePaso(SEGUIMIENTO_INICIAL, lote(), estado({ disponibles: 0, pendientes: 0 }))).toMatchObject({ seguir: false, motivo: "terminado" });
  });

  it("los fallos programados para más tarde no cuentan como trabajo: no hay bucle infinito", () => {
    const solo = estado({ pendientes: 0, disponibles: 0, fallidos: 5, reintentoProgramado: 5 });
    expect(siguientePaso(SEGUIMIENTO_INICIAL, lote({ clasificados: 0, fallidos: 5 }), solo)).toMatchObject({ seguir: false, motivo: "terminado" });
  });

  it("si todo falla lote tras lote, se detiene", () => {
    let seguimiento = SEGUIMIENTO_INICIAL;
    let paso = siguientePaso(seguimiento, lote({ clasificados: 0, fallidos: 5 }), estado());
    for (let i = 1; i < MAX_LOTES_FALLIDOS; i++) {
      expect(paso.seguir).toBe(true);
      seguimiento = paso.seguimiento;
      paso = siguientePaso(seguimiento, lote({ clasificados: 0, fallidos: 5 }), estado());
    }
    expect(paso).toMatchObject({ seguir: false, motivo: "modelo_caido" });
  });

  it("un lote con algún acierto reinicia la cuenta de fallos", () => {
    const tras = siguientePaso({ fallosSeguidos: 1, esperasSeguidas: 0 }, lote({ clasificados: 1, fallidos: 4 }), estado());
    expect(tras.seguimiento).toEqual(SEGUIMIENTO_INICIAL);
  });

  it("si otra pestaña tiene la cola, espera y acaba por parar", () => {
    let seguimiento = SEGUIMIENTO_INICIAL;
    const enCurso = estado({ procesando: 5, disponibles: 0 });
    const vacio = lote({ reclamados: 0, clasificados: 0 });
    for (let i = 0; i < MAX_ESPERAS_SEGUIDAS; i++) {
      const paso = siguientePaso(seguimiento, vacio, enCurso);
      expect(paso).toMatchObject({ seguir: true, esperarMs: 3_000 });
      seguimiento = paso.seguimiento;
    }
    expect(siguientePaso(seguimiento, vacio, enCurso)).toMatchObject({ seguir: false, motivo: "sin_avance" });
  });
});
