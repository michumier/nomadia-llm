import { describe, expect, it } from "vitest";
import { esRol, rutaInicial, rutaPermitida } from "../../src/nucleo/dominio/acceso";

describe("acceso por rol", () => {
  it("cada rol entra por su pantalla", () => {
    expect(rutaInicial("admin")).toBe("/admin");
    expect(rutaInicial("responsable")).toBe("/tablero");
  });

  it("el responsable no entra en /admin ni en sus subrutas", () => {
    expect(rutaPermitida("responsable", "/admin")).toBe(false);
    expect(rutaPermitida("responsable", "/admin/tickets")).toBe(false);
  });

  it("el admin no usa el tablero personal de un responsable", () => {
    expect(rutaPermitida("admin", "/tablero")).toBe(false);
    expect(rutaPermitida("admin", "/resumen")).toBe(false);
    expect(rutaPermitida("admin", "/admin/tablero")).toBe(true);
  });

  it("un prefijo parecido no cuenta como la misma ruta", () => {
    expect(rutaPermitida("responsable", "/administracion")).toBe(true);
  });

  it("las rutas comunes valen para todos", () => {
    expect(rutaPermitida("responsable", "/tickets/abc")).toBe(true);
    expect(rutaPermitida("admin", "/tickets/abc")).toBe(true);
  });

  it("solo reconoce los dos roles", () => {
    expect(esRol("admin")).toBe(true);
    expect(esRol("responsable")).toBe(true);
    expect(esRol("superadmin")).toBe(false);
    expect(esRol(undefined)).toBe(false);
  });
});
