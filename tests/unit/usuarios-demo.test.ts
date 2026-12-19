import { describe, expect, it } from "vitest";
import { CATEGORIAS, NOMBRE_CATEGORIA } from "../../src/nucleo/dominio/categorias";
import { USUARIOS_DEMO } from "../../src/nucleo/dominio/usuarios-demo";

describe("usuarios y categorías de demostración", () => {
  it("hay un admin y cuatro responsables, con correos distintos", () => {
    expect(USUARIOS_DEMO.filter((u) => u.rol === "admin")).toHaveLength(1);
    expect(USUARIOS_DEMO.filter((u) => u.rol === "responsable")).toHaveLength(4);
    expect(new Set(USUARIOS_DEMO.map((u) => u.email)).size).toBe(USUARIOS_DEMO.length);
  });

  it("cada categoría tiene exactamente un responsable y el admin ninguna", () => {
    for (const categoria of CATEGORIAS) {
      expect(USUARIOS_DEMO.filter((u) => u.categoria === categoria)).toHaveLength(1);
    }
    expect(USUARIOS_DEMO.find((u) => u.rol === "admin")?.categoria).toBeNull();
  });

  it("las contraseñas son distintas por usuario y no cortas", () => {
    const claves = USUARIOS_DEMO.map((u) => u.password);
    expect(new Set(claves).size).toBe(claves.length);
    for (const clave of claves) expect(clave.length).toBeGreaterThanOrEqual(12);
  });

  it("las cuatro categorías tienen nombre", () => {
    expect(CATEGORIAS).toHaveLength(4);
    for (const categoria of CATEGORIAS) expect(NOMBRE_CATEGORIA[categoria]).toBeTruthy();
  });
});
