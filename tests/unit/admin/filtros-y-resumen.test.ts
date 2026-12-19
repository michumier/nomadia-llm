import { describe, expect, it } from "vitest";
import { criterioDeSituacion, hayFiltro, hrefConFiltro, leerFiltro, SIN_FILTRO } from "../../../src/nucleo/dominio/filtros-admin";
import { resumirTickets, type FilaResumen } from "../../../src/nucleo/dominio/resumen-admin";

const IRENE = "11111111-1111-4111-8111-111111111111";
const LUCIA = "22222222-2222-4222-8222-222222222222";

describe("filtros del admin en la URL", () => {
  it("lee categoría, estado y responsable conocidos", () => {
    expect(leerFiltro({ categoria: "tecnico", estado: "en_curso", responsable: IRENE }, [IRENE, LUCIA])).toEqual({
      categoria: "tecnico",
      situacion: "en_curso",
      responsable: IRENE,
    });
  });

  it("ignora lo que no reconoce en vez de romper: valores raros, ids desconocidos y listas", () => {
    expect(leerFiltro({ categoria: "x", estado: "<script>", responsable: "no-existe" }, [IRENE])).toEqual(SIN_FILTRO);
    expect(leerFiltro({ categoria: ["reservas", "tecnico"] }, [])).toMatchObject({ categoria: "reservas" });
    expect(leerFiltro({ categoria: "" }, [])).toEqual(SIN_FILTRO);
  });

  it("acepta las situaciones sin clasificar y en cola", () => {
    expect(leerFiltro({ estado: "sin_clasificar" }, []).situacion).toBe("sin_clasificar");
    expect(leerFiltro({ estado: "en_cola" }, []).situacion).toBe("en_cola");
  });

  it("cada enlace conserva los demás filtros y cambia solo uno", () => {
    const filtro = { categoria: "reservas", situacion: "nuevo", responsable: IRENE } as const;
    expect(hrefConFiltro("/admin/tickets", filtro, { categoria: "tecnico" })).toBe(
      `/admin/tickets?estado=nuevo&categoria=tecnico&responsable=${IRENE}`,
    );
    expect(hrefConFiltro("/admin/tickets", filtro, { situacion: null, responsable: null })).toBe("/admin/tickets?categoria=reservas");
    expect(hrefConFiltro("/admin/tablero", SIN_FILTRO, {})).toBe("/admin/tablero");
  });

  it("sabe si hay algún filtro puesto", () => {
    expect(hayFiltro(SIN_FILTRO)).toBe(false);
    expect(hayFiltro({ ...SIN_FILTRO, responsable: IRENE })).toBe(true);
  });

  it("traduce la situación a lo que se pregunta a la base", () => {
    expect(criterioDeSituacion("resuelto")).toEqual({ estado: "resuelto" });
    expect(criterioDeSituacion("sin_clasificar")).toEqual({ clasificacion: ["fallido"] });
    expect(criterioDeSituacion("en_cola")).toEqual({ clasificacion: ["pendiente", "procesando"] });
  });
});

describe("resumen del admin", () => {
  const responsables = [
    { id: LUCIA, nombre: "Lucía Vega" },
    { id: IRENE, nombre: "Irene Salas" },
  ];
  const filas: FilaResumen[] = [
    { clasificacion: "clasificado", estado: "nuevo", responsableId: IRENE },
    { clasificacion: "clasificado", estado: "nuevo", responsableId: LUCIA },
    { clasificacion: "clasificado", estado: "resuelto", responsableId: IRENE },
    { clasificacion: "fallido", estado: null, responsableId: null },
    { clasificacion: "pendiente", estado: null, responsableId: null },
    { clasificacion: "procesando", estado: null, responsableId: null },
  ];

  it("las cifras suman el total y reparten por estado y por responsable", () => {
    const r = resumirTickets(filas, responsables);
    expect(r.total).toBe(6);
    expect(r.porEstado).toEqual({ nuevo: 2, en_curso: 0, esperando_cliente: 0, resuelto: 1 });
    expect(r.sinClasificar).toBe(1);
    expect(r.enCola).toBe(2);
    const porEstado = Object.values(r.porEstado).reduce((a, b) => a + b, 0);
    expect(porEstado + r.sinClasificar + r.enCola).toBe(r.total);
  });

  it("lista a todos los responsables por nombre, también los que no llevan nada", () => {
    const r = resumirTickets(filas, [...responsables, { id: "3", nombre: "Álvaro Pons" }]);
    expect(r.porResponsable.map((x) => x.responsable.nombre)).toEqual(["Álvaro Pons", "Irene Salas", "Lucía Vega"]);
    expect(r.porResponsable.map((x) => x.total)).toEqual([0, 2, 1]);
  });

  it("sin tickets todo es cero", () => {
    expect(resumirTickets([], responsables).total).toBe(0);
  });
});
