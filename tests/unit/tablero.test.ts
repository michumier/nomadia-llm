import { describe, expect, it } from "vitest";
import { agruparPorEstado, moverEnLista, ordenarTarjetas, urgentesNuevos, type Tarjeta } from "@/nucleo/dominio/tablero";

function tarjeta(id: string, cambios: Partial<Tarjeta> = {}): Tarjeta {
  return {
    id,
    remitente: "Remitente",
    asunto: `Asunto ${id}`,
    resumen: "",
    recibido: "2026-01-01T10:00:00Z",
    urgente: false,
    revisar: false,
    estado: "nuevo",
    categoria: "reservas",
    confianza: "alta",
    responsable: "Lucía Ferrer",
    ...cambios,
  };
}

describe("tablero", () => {
  it("pone primero las urgentes y, dentro de cada grupo, las más antiguas", () => {
    const orden = ordenarTarjetas([
      tarjeta("a", { recibido: "2026-01-03T10:00:00Z" }),
      tarjeta("b", { recibido: "2026-01-01T10:00:00Z" }),
      tarjeta("c", { recibido: "2026-01-05T10:00:00Z", urgente: true }),
      tarjeta("d", { recibido: "2026-01-02T10:00:00Z", urgente: true }),
    ]);
    expect(orden.map((t) => t.id)).toEqual(["d", "c", "b", "a"]);
  });

  it("desempata por id para que el orden no cambie entre cargas", () => {
    expect(ordenarTarjetas([tarjeta("z"), tarjeta("m")]).map((t) => t.id)).toEqual(["m", "z"]);
  });

  it("agrupa por estado, deja vacías las columnas sin tickets y no pierde ninguno", () => {
    const grupos = agruparPorEstado([
      tarjeta("1", { estado: "resuelto" }),
      tarjeta("2", { estado: "nuevo" }),
      tarjeta("3", { estado: "nuevo" }),
    ]);
    expect(grupos.nuevo).toHaveLength(2);
    expect(grupos.resuelto).toHaveLength(1);
    expect(grupos.en_curso).toEqual([]);
    expect(grupos.esperando_cliente).toEqual([]);
  });

  it("el movimiento optimista cambia solo la tarjeta indicada y no toca la lista original", () => {
    const original = [tarjeta("1"), tarjeta("2")];
    const movida = moverEnLista(original, "2", "en_curso");
    expect(movida.map((t) => t.estado)).toEqual(["nuevo", "en_curso"]);
    expect(original[1]?.estado).toBe("nuevo");
  });

  it("cuenta solo las urgentes que siguen en Nuevo", () => {
    expect(
      urgentesNuevos([
        tarjeta("1", { urgente: true }),
        tarjeta("2", { urgente: true, estado: "resuelto" }),
        tarjeta("3"),
      ]),
    ).toBe(1);
  });
});
