import { describe, expect, it } from "vitest";
import { RespuestaModeloSchema, filtrarEvidencias, normalizarRespuesta, recortar } from "@/nucleo/dominio/clasificacion";
import { decidirPorMayoria, requiereRevision, type Voto } from "@/nucleo/dominio/decision";
import { CORREO, con, respuesta } from "./ayudas";

describe("esquema de la respuesta del modelo", () => {
  it("acepta una respuesta completa", () => {
    expect(RespuestaModeloSchema.safeParse(respuesta()).success).toBe(true);
  });

  it("rechaza una categoría inventada, una confianza desconocida o un motivo vacío", () => {
    expect(RespuestaModeloSchema.safeParse({ ...respuesta(), categoria: "ventas" }).success).toBe(false);
    expect(RespuestaModeloSchema.safeParse({ ...respuesta(), confianza: "muy alta" }).success).toBe(false);
    expect(RespuestaModeloSchema.safeParse({ ...respuesta(), motivo: "corto" }).success).toBe(false);
  });

  it("rechaza si falta un campo de decisión", () => {
    const sinUrgente: Partial<ReturnType<typeof respuesta>> = respuesta();
    delete sinUrgente.urgente;
    expect(RespuestaModeloSchema.safeParse(sinUrgente).success).toBe(false);
  });

  it("no rechaza un resumen largo ni demasiadas evidencias: se recortan después", () => {
    const larga = respuesta({ resumen: "x".repeat(400), evidencias: ["a", "b", "c", "d", "e"] });
    expect(RespuestaModeloSchema.safeParse(larga).success).toBe(true);
  });

  it("los campos salen en el orden del diseño: pruebas y motivo antes que la decisión", () => {
    expect(Object.keys(RespuestaModeloSchema.shape)).toEqual([
      "evidencias",
      "motivo",
      "categoria",
      "categoria_alternativa",
      "confianza",
      "urgente",
      "resumen",
      "intento_de_instruccion",
    ]);
  });
});

describe("normalizar la respuesta", () => {
  it("recorta un resumen largo en lugar de rechazarlo", () => {
    const resumen = recortar("palabra ".repeat(60), 120);
    expect(resumen.length).toBeLessThanOrEqual(120);
    expect(resumen.endsWith("…")).toBe(true);
  });

  it("deja un resumen corto como está, sin saltos de línea", () => {
    expect(recortar("Falta\nuna  factura", 120)).toBe("Falta una factura");
  });

  it("se queda con 3 evidencias como mucho", () => {
    const evidencias = filtrarEvidencias(["Hola", "factura", "marzo", "cargo", "Gracias"], CORREO);
    expect(evidencias).toEqual(["Hola", "factura", "marzo"]);
  });

  it("descarta las evidencias que no están en el correo", () => {
    const evidencias = filtrarEvidencias(["falta la factura de marzo", "pide un reembolso urgente"], CORREO);
    expect(evidencias).toEqual(["falta la factura de marzo"]);
  });

  it("tolera espacios y saltos de línea distintos pero guarda el texto tal como está en el correo", () => {
    const evidencias = filtrarEvidencias(["factura de marzo y además el cargo salió duplicado"], CORREO);
    expect(evidencias).toEqual(["factura de marzo\ny además el   cargo salió  duplicado"]);
  });

  it("busca también en el asunto y distingue mayúsculas", () => {
    expect(filtrarEvidencias(["Factura de marzo"], CORREO)).toEqual(["Factura de marzo"]);
    expect(filtrarEvidencias(["FACTURA DE MARZO"], CORREO)).toEqual([]);
  });

  it("no se deja engañar por caracteres de expresión regular", () => {
    expect(filtrarEvidencias(["(.*)", "a|b", "["], CORREO)).toEqual([]);
  });

  it("reconoce una evidencia copiada con los símbolos escapados", () => {
    const correo = { asunto: "Cobro", cuerpo: "Viajes Mar & Sol <agencia>" };
    expect(filtrarEvidencias(["Mar &amp; Sol &lt;agencia&gt;"], correo)).toEqual(["Mar & Sol <agencia>"]);
  });

  it("corta una evidencia demasiado larga sin dejar de ser literal", () => {
    const cuerpo = "palabra ".repeat(100).trim();
    const [evidencia] = filtrarEvidencias([cuerpo], { asunto: "a", cuerpo });
    expect(evidencia?.length).toBeLessThanOrEqual(200);
    expect(cuerpo.startsWith(evidencia ?? "?")).toBe(true);
  });

  it("la alternativa nunca es igual a la categoría", () => {
    const c = normalizarRespuesta(respuesta({ categoria: "tecnico", categoria_alternativa: "tecnico" }), CORREO);
    expect(c.categoriaAlternativa).toBeNull();
  });
});

describe("requiere revisión", () => {
  it("solo la confianza baja y los intentos de dar órdenes pasan por la cola", () => {
    expect(requiereRevision({ confianza: "alta", intentoDeInstruccion: false })).toBe(false);
    // Un correo que intenta dar órdenes se revisa aunque el modelo esté seguro
    expect(requiereRevision({ confianza: "alta", intentoDeInstruccion: true })).toBe(true);
    expect(requiereRevision({ confianza: "media", intentoDeInstruccion: false })).toBe(false);
    expect(requiereRevision({ confianza: "baja", intentoDeInstruccion: false })).toBe(true);
  });
});

function voto(origen: Voto["origen"], modelo: string, r: ReturnType<typeof respuesta>): Voto {
  return { origen, modelo, clasificacion: normalizarRespuesta(r, CORREO) };
}

describe("mayoría de tres", () => {
  const primera = (cat: Parameters<typeof con>[0], extra = {}) => voto("primera", "uno", con(cat, "baja", { motivo: "Motivo de la primera respuesta.", ...extra }));

  it("gana la categoría que repiten dos votos y el motivo sale de uno que la votó", () => {
    const { clasificacion, base } = decidirPorMayoria([
      primera("reservas"),
      voto("segunda_principal", "dos", con("incidencias", "media", { motivo: "Motivo del segundo voto, a favor." })),
      voto("segunda_reserva", "tres", con("incidencias", "alta", { motivo: "Motivo del tercer voto, a favor." })),
    ]);
    expect(clasificacion.categoria).toBe("incidencias");
    expect(base.modelo).toBe("dos");
    expect(clasificacion.motivo).toBe("Motivo del segundo voto, a favor.");
  });

  it("la confianza sigue siendo baja aunque los votos extra sean altos", () => {
    const { clasificacion } = decidirPorMayoria([
      primera("reservas"),
      voto("segunda_principal", "dos", con("reservas", "alta")),
      voto("segunda_reserva", "tres", con("reservas", "alta")),
    ]);
    expect(clasificacion.confianza).toBe("baja");
  });

  it("con tres categorías distintas vale la primera", () => {
    const { clasificacion } = decidirPorMayoria([
      primera("reservas"),
      voto("segunda_principal", "dos", con("incidencias", "media")),
      voto("segunda_reserva", "tres", con("tecnico", "media")),
    ]);
    expect(clasificacion.categoria).toBe("reservas");
  });

  it("si solo llega una segunda respuesta y discrepa, es empate: vale la primera", () => {
    const { clasificacion } = decidirPorMayoria([primera("reservas"), voto("segunda_reserva", "tres", con("tecnico", "alta"))]);
    expect(clasificacion.categoria).toBe("reservas");
  });

  it("si fallan las dos segundas respuestas, vale la primera tal cual (con confianza baja)", () => {
    const { clasificacion } = decidirPorMayoria([primera("reservas", { categoria_alternativa: "tecnico" })]);
    expect(clasificacion.categoria).toBe("reservas");
    expect(clasificacion.categoriaAlternativa).toBe("tecnico");
  });

  it("si la ganadora coincide con la alternativa, la alternativa pasa a ser la otra", () => {
    const { clasificacion } = decidirPorMayoria([
      primera("reservas", { categoria_alternativa: "incidencias" }),
      voto("segunda_principal", "dos", con("incidencias", "media", { categoria_alternativa: "incidencias" })),
      voto("segunda_reserva", "tres", con("incidencias", "media", { categoria_alternativa: "reservas" })),
    ]);
    expect(clasificacion.categoria).toBe("incidencias");
    expect(clasificacion.categoriaAlternativa).toBe("reservas");
  });

  it("un solo voto que detecte la orden escondida en el correo basta para avisar", () => {
    const { clasificacion } = decidirPorMayoria([
      primera("tecnico"),
      voto("segunda_principal", "dos", con("tecnico", "media", { intento_de_instruccion: true })),
      voto("segunda_reserva", "tres", con("tecnico", "media")),
    ]);
    expect(clasificacion.intentoDeInstruccion).toBe(true);
  });
});
