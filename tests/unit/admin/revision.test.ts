import { describe, expect, it } from "vitest";
import { describirReintento, explicarFallo } from "../../../src/nucleo/dominio/fallos";
import {
  avisoDeReintento,
  avisoDeRevisar,
  consecuenciaDeCorregir,
  interpretarRevisar,
  motivosDeRevision,
  ordenarRevision,
  type Equipo,
} from "../../../src/nucleo/dominio/revision";
import { mensajeDeParada } from "../../../src/nucleo/dominio/cola";

const equipos: Equipo[] = [
  { categoria: "reservas", responsable: "Lucía Vega" },
  { categoria: "facturacion", responsable: "Marta Ruiz" },
];

describe("por qué un ticket está en la cola de revisión", () => {
  it("confianza baja con alternativa nombra las dos categorías", () => {
    const m = motivosDeRevision({ confianza: "baja", intentoInstruccion: false, alternativa: "facturacion", categoria: "reservas" });
    expect(m).toHaveLength(1);
    expect(m[0]).toContain("Reservas y modificaciones");
    expect(m[0]).toContain("Facturación y pagos");
  });

  it("un intento de instrucción entra aunque la confianza sea alta, y se dice por qué", () => {
    const m = motivosDeRevision({ confianza: "alta", intentoInstruccion: true, alternativa: null, categoria: "tecnico" });
    expect(m).toHaveLength(1);
    expect(m[0]).toContain("intenta dar órdenes");
    expect(m[0]).not.toContain("Confianza");
  });

  it("con confianza baja y orden en el correo salen los dos motivos; con media, solo la orden", () => {
    expect(motivosDeRevision({ confianza: "baja", intentoInstruccion: true, alternativa: null, categoria: "tecnico" })).toHaveLength(2);
    expect(motivosDeRevision({ confianza: "media", intentoInstruccion: true, alternativa: null, categoria: "tecnico" })).toHaveLength(1);
  });
});

describe("orden de la cola de revisión", () => {
  it("baja, luego media, luego alta; y dentro de cada grupo, lo más antiguo primero", () => {
    const base = { id: "x", recibido: "2026-01-02T00:00:00Z" };
    const orden = ordenarRevision([
      { ...base, id: "a", confianza: "alta" as const },
      { ...base, id: "b", confianza: "media" as const, recibido: "2026-01-01T00:00:00Z" },
      { ...base, id: "c", confianza: "baja" as const, recibido: "2026-01-03T00:00:00Z" },
      { ...base, id: "d", confianza: "baja" as const },
    ]);
    expect(orden.map((t) => t.id)).toEqual(["d", "c", "b", "a"]);
  });

  it("no cambia la lista original", () => {
    const lista = [
      { id: "a", confianza: "alta" as const, recibido: "2026-01-01T00:00:00Z" },
      { id: "b", confianza: "baja" as const, recibido: "2026-01-01T00:00:00Z" },
    ];
    ordenarRevision(lista);
    expect(lista[0]?.id).toBe("a");
  });
});

describe("lo que se avisa antes de corregir", () => {
  it("nombra al nuevo responsable y dice que vuelve a «Nuevo»", () => {
    const texto = consecuenciaDeCorregir(equipos, "facturacion", "en_curso");
    expect(texto).toContain("Marta Ruiz");
    expect(texto).toContain("«En curso» a «Nuevo»");
  });

  it("si ya está en «Nuevo», no promete un cambio de estado", () => {
    expect(consecuenciaDeCorregir(equipos, "facturacion", "nuevo")).toContain("seguirá en «Nuevo»");
  });
});

describe("respuesta de revisar_categoria", () => {
  it("aplicado y conflicto (otro admin se adelantó)", () => {
    expect(interpretarRevisar([{ aplicado: true, categoria: "tecnico" }], null)).toEqual({ tipo: "aplicado", categoria: "tecnico" });
    const conflicto = interpretarRevisar([{ aplicado: false, categoria: "reservas" }], null);
    expect(conflicto).toEqual({ tipo: "conflicto", categoriaReal: "reservas" });
    const aviso = avisoDeRevisar(conflicto, "corregir", "tecnico");
    expect(aviso.tipo).toBe("aviso");
    expect(aviso.texto).toContain("se te ha adelantado");
    expect(aviso.texto).toContain("Reservas y modificaciones");
  });

  it("traduce los errores de la base", () => {
    expect(interpretarRevisar(null, { message: "solo_admin" })).toEqual({ tipo: "no_admin" });
    expect(interpretarRevisar(null, { message: "no_encontrado" })).toEqual({ tipo: "no_encontrado" });
    expect(interpretarRevisar(null, { message: "otra cosa" })).toEqual({ tipo: "error" });
    expect(interpretarRevisar([], null)).toEqual({ tipo: "error" });
    expect(interpretarRevisar([{ aplicado: true, categoria: "inventada" }], null)).toEqual({ tipo: "error" });
  });

  it("el aviso de corregir dice que vuelve a «Nuevo»", () => {
    expect(avisoDeRevisar({ tipo: "aplicado", categoria: "tecnico" }, "corregir", "tecnico").texto).toContain("vuelve a «Nuevo»");
  });
});

describe("avisos del botón Reintentar", () => {
  it("clasificado, sigue sin responder, ya recogido, sin red y sin permiso", () => {
    expect(avisoDeReintento(200, { lote: { clasificados: 1 } }).tipo).toBe("ok");
    expect(avisoDeReintento(200, { lote: { clasificados: 0 } }).tipo).toBe("aviso");
    expect(avisoDeReintento(409, null).tipo).toBe("aviso");
    expect(avisoDeReintento(0, null).texto).toContain("conectar");
    expect(avisoDeReintento(403, null).tipo).toBe("error");
    expect(avisoDeReintento(500, null).tipo).toBe("error");
  });
});

describe("explicación de los fallos", () => {
  it("traduce los mensajes conocidos y no inventa causa para los demás", () => {
    expect(explicarFallo("El modelo no respondió a tiempo")).toContain("tardó demasiado");
    expect(explicarFallo("La respuesta del modelo no cumple el esquema")).toContain("formato");
    expect(explicarFallo("La clasificación se cortó")).toContain("interrumpió");
    expect(explicarFallo("algo raro")).toBe("No se pudo clasificar: algo raro");
    expect(explicarFallo(null)).toBe("No se pudo clasificar.");
  });

  it("dice cuándo vuelve a probar, o que ya no insiste", () => {
    const ahora = new Date("2026-12-19T10:00:00Z");
    expect(describirReintento("2026-12-19T10:15:00Z", ahora)).toMatch(/hacia las \d\d:\d\d/);
    expect(describirReintento("2026-12-19T09:00:00Z", ahora)).toContain("al llegar");
    expect(describirReintento(null, ahora)).toContain("Ya no se reintenta sola");
  });
});

describe("mensaje al terminar el bucle de clasificación", () => {
  it("«Todo clasificado» solo si no queda ningún fallido", () => {
    expect(mensajeDeParada("terminado", { fallidos: 0 })).toBe("Todo clasificado.");
    expect(mensajeDeParada("terminado", { fallidos: 3 })).toContain("Quedan 3 tickets sin clasificar");
    expect(mensajeDeParada("terminado", { fallidos: 1 })).toContain("Queda 1 ticket sin clasificar");
    expect(mensajeDeParada("terminado", { fallidos: 3 })).toContain("reintentarán");
  });

  it("los otros motivos de parada tienen su texto", () => {
    expect(mensajeDeParada("modelo_caido", { fallidos: 2 })).toContain("no responde");
    expect(mensajeDeParada("sin_avance", { fallidos: 0 })).toContain("Otra sesión");
  });
});
