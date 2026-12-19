import { describe, expect, it } from "vitest";
import { importarCorreos } from "@/nucleo/casos/importar-correos";
import { esFechaValida, validarArchivo } from "@/nucleo/dominio/importacion";
import { TOPES_POR_DEFECTO, leerTopes } from "@/nucleo/dominio/limites";
import { archivo, colaEnMemoria, crudo } from "./ayudas";

const limites = TOPES_POR_DEFECTO.importacion;

function validar(texto: string, l = limites) {
  const r = validarArchivo(texto, l);
  if (!r.ok) throw new Error(r.motivo);
  return r;
}

describe("validarArchivo", () => {
  it("acepta cualquier cantidad: 120 correos generados, sin números fijos", () => {
    const r = validar(archivo(Array.from({ length: 120 }, (_, i) => crudo(i + 1))));
    expect(r.leidos).toBe(120);
    expect(r.correos).toHaveLength(120);
    expect(r.errores).toEqual([]);
  });

  it("un JSON roto se rechaza entero, con motivo", () => {
    expect(validarArchivo("[{", limites)).toEqual({ ok: false, motivo: "El archivo no es un JSON válido." });
  });

  it("si no es una lista o está vacía, se rechaza", () => {
    expect(validarArchivo('{"a":1}', limites).ok).toBe(false);
    expect(validarArchivo("[]", limites).ok).toBe(false);
  });

  it("los correos erróneos se señalan con posición, id y motivo, y no paran al resto", () => {
    const r = validar(archivo([crudo(1), crudo(2, { subject: undefined }), "texto", crudo(4, { from_email: "no-es-correo" }), crudo(5)]));
    expect(r.correos.map((c) => c.id)).toEqual(["T-001", "T-005"]);
    expect(r.errores).toEqual([
      { posicion: 2, id: "T-002", motivo: "falta subject" },
      { posicion: 3, id: null, motivo: "no es un objeto con los campos de un correo" },
      { posicion: 4, id: "T-004", motivo: "from_email no es un correo válido" },
    ]);
  });

  it("un id repetido dentro del archivo: vale el primero y el segundo se señala", () => {
    const r = validar(archivo([crudo(1), crudo(2), crudo(1, { subject: "Otro" })]));
    expect(r.correos.map((c) => c.id)).toEqual(["T-001", "T-002"]);
    expect(r.errores).toHaveLength(1);
    expect(r.errores[0]).toMatchObject({ posicion: 3, id: "T-001" });
    expect(r.errores[0]?.motivo).toContain("posición 1");
  });

  it("valida las fechas: con zona horaria y existentes", () => {
    expect(esFechaValida("2026-02-02T08:58:00+01:00")).toBe(true);
    expect(esFechaValida("2026-02-02T08:58:00Z")).toBe(true);
    expect(esFechaValida("2028-02-29T10:00:00Z")).toBe(true);
    expect(esFechaValida("2026-02-30T08:58:00+01:00")).toBe(false);
    expect(esFechaValida("2026-02-29T08:58:00Z")).toBe(false);
    expect(esFechaValida("2026-02-02T25:00:00Z")).toBe(false);
    expect(esFechaValida("2026-02-02T08:58:00")).toBe(false);
    expect(esFechaValida("ayer")).toBe(false);
    const r = validar(archivo([crudo(1, { received_at: "2026-13-01T00:00:00Z" })]));
    expect(r.errores[0]?.motivo).toContain("received_at");
  });

  it("rechaza el carácter nulo, que haría fallar a la base", () => {
    const r = validar(archivo([crudo(1, { body: "hola\u0000mundo" })]));
    expect(r.correos).toEqual([]);
    expect(r.errores[0]?.motivo).toBe("body tiene caracteres no válidos");
  });

  it("los topes de tamaño, cantidad y cuerpo son configurables", () => {
    expect(validarArchivo(archivo([crudo(1)]), { ...limites, maxBytes: 10 }).ok).toBe(false);
    expect(validarArchivo(archivo([crudo(1), crudo(2)]), { ...limites, maxCorreos: 1 }).ok).toBe(false);
    const r = validar(archivo([crudo(1, { body: "x".repeat(50) })]), { ...limites, maxCuerpo: 20 });
    expect(r.errores[0]?.motivo).toBe("body supera 20 caracteres");
  });

  it("los campos de más se ignoran: una «categoria» del archivo no llega al resultado", () => {
    const r = validar(archivo([crudo(1, { categoria: "facturacion", category: "x", owner_id: "yo", status: "resuelto" })]));
    expect(Object.keys(r.correos[0] ?? {}).sort()).toEqual(["asunto", "cuerpo", "email", "id", "nombre", "recibidoEn"]);
    expect(JSON.stringify(r.correos)).not.toContain("facturacion");
  });
});

describe("importarCorreos", () => {
  it("una «categoria» en el JSON no llega a la cola", async () => {
    const cola = colaEnMemoria();
    await importarCorreos({ cola }, archivo([crudo(1, { categoria: "facturacion" })]), limites);
    expect(JSON.stringify(cola.importaciones)).not.toContain("facturacion");
    expect(cola.filas[0]?.categoria).toBeNull();
  });

  it("cuenta nuevos, repetidos, distintos y erróneos, y no pisa lo distinto", async () => {
    const cola = colaEnMemoria();
    await importarCorreos({ cola }, archivo([crudo(1), crudo(2)]), limites);
    const r = await importarCorreos({ cola }, archivo([crudo(1), crudo(2, { body: "Otro contenido" }), crudo(3), { id: "T-004" }]), limites);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.resumen).toMatchObject({ leidos: 4, nuevos: 1, repetidos: 1, distintos: 1, erroneos: 1, idsDistintos: ["T-002"] });
    expect(cola.filas.find((f) => f.externo === "T-002")?.correo.cuerpo).not.toBe("Otro contenido");
  });

  it("120 correos se envían en trozos y entran todos; importar otra vez no duplica", async () => {
    const cola = colaEnMemoria();
    const texto = archivo(Array.from({ length: 120 }, (_, i) => crudo(i + 1)));
    const primera = await importarCorreos({ cola }, texto, limites);
    const segunda = await importarCorreos({ cola }, texto, limites);
    if (!primera.ok || !segunda.ok) throw new Error("falló");
    expect(primera.resumen.nuevos).toBe(120);
    expect(segunda.resumen.repetidos).toBe(120);
    expect(cola.filas).toHaveLength(120);
    expect(cola.importaciones.length).toBeGreaterThan(2);
  });

  it("un archivo rechazado no toca la cola", async () => {
    const cola = colaEnMemoria();
    const r = await importarCorreos({ cola }, "nada", limites);
    expect(r.ok).toBe(false);
    expect(cola.importaciones).toEqual([]);
  });
});

describe("leerTopes", () => {
  it("usa los valores por defecto y lee el entorno", () => {
    expect(leerTopes({})).toEqual(TOPES_POR_DEFECTO);
    expect(leerTopes({ MAX_IMPORT_EMAILS: "20", MAX_BODY_CHARS: "" }).importacion).toMatchObject({ maxCorreos: 20, maxCuerpo: 20_000 });
  });

  it("falla pronto con un valor mal escrito o por encima de lo que admite la base", () => {
    expect(() => leerTopes({ MAX_IMPORT_BYTES: "mucho" })).toThrow("MAX_IMPORT_BYTES");
    expect(() => leerTopes({ MAX_BODY_CHARS: "200000" })).toThrow("MAX_BODY_CHARS");
  });
});
