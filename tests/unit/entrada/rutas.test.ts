import { beforeEach, describe, expect, it, vi } from "vitest";
import { secretoCoincide, secretoDeCabecera } from "@/adaptadores/web/secreto";
import { colaEnMemoria, entrante, type ColaEnMemoria } from "./ayudas";

vi.mock("server-only", () => ({}));
const sesion = vi.hoisted(() => ({ actual: null as null | { perfil: { id: string; rol: "admin" | "responsable" } } }));
vi.mock("@/adaptadores/supabase/sesion", () => ({ obtenerSesion: async () => sesion.actual }));
const montaje = vi.hoisted(() => ({ cola: null as unknown }));
vi.mock("@/montaje", async () => {
  const { TOPES_POR_DEFECTO } = await import("@/nucleo/dominio/limites");
  const ayudas = await import("../clasificador/ayudas");
  return {
    montarCola: () => ({ cola: montaje.cola, topes: TOPES_POR_DEFECTO }),
    montarClasificador: () => ({
      cola: montaje.cola,
      modelo: ayudas.modeloFalso(() => ayudas.ok(ayudas.respuesta())),
      turnos: ayudas.turnosContados(),
      topes: TOPES_POR_DEFECTO,
    }),
  };
});

const { POST: cola } = await import("@/app/api/cola/route");
const { POST: clasificar } = await import("@/app/api/clasificar/route");
const { POST: importar } = await import("@/app/api/importar/route");
const { POST: reiniciar } = await import("@/app/api/reiniciar/route");

let datos: ColaEnMemoria;
const admin = { perfil: { id: "admin", rol: "admin" as const } };

function peticion(ruta: string, opciones: { cabeceras?: Record<string, string>; cuerpo?: string } = {}): Request {
  return new Request(`http://localhost:3000${ruta}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...opciones.cabeceras },
    body: opciones.cuerpo ?? "{}",
  });
}

beforeEach(async () => {
  datos = colaEnMemoria();
  montaje.cola = datos;
  sesion.actual = null;
  vi.stubEnv("COLA_SECRET", "secreto-de-prueba-que-es-largo");
  await datos.importar([entrante(1), entrante(2)]);
});

describe("secreto", () => {
  it("compara bien, también con longitudes distintas", () => {
    expect(secretoCoincide("abc", "abc")).toBe(true);
    expect(secretoCoincide("abc", "abcd")).toBe(false);
    expect(secretoCoincide(null, "abc")).toBe(false);
    expect(secretoCoincide("", "")).toBe(false);
    expect(secretoDeCabecera("Bearer xyz")).toBe("xyz");
    expect(secretoDeCabecera("Basic xyz")).toBeNull();
  });
});

describe("/api/cola", () => {
  it("con el secreto bueno procesa la cola", async () => {
    const r = await cola(peticion("/api/cola", { cabeceras: { authorization: "Bearer secreto-de-prueba-que-es-largo" } }));
    expect(r.status).toBe(200);
    expect(datos.filas.every((f) => f.estado === "clasificado")).toBe(true);
  });

  it("con un secreto malo o sin él: 401 y no toca nada", async () => {
    expect((await cola(peticion("/api/cola", { cabeceras: { authorization: "Bearer otro" } }))).status).toBe(401);
    expect((await cola(peticion("/api/cola"))).status).toBe(401);
    expect(datos.filas.every((f) => f.estado === "pendiente")).toBe(true);
  });

  it("si el servidor no tiene secreto configurado, nadie entra", async () => {
    vi.stubEnv("COLA_SECRET", "");
    const r = await cola(peticion("/api/cola", { cabeceras: { authorization: "Bearer " } }));
    expect(r.status).toBe(503);
  });
});

describe("rutas de administración", () => {
  const rutas = [
    ["/api/clasificar", clasificar],
    ["/api/importar?archivo=defecto", importar],
    ["/api/reiniciar", reiniciar],
  ] as const;

  it.each(rutas)("%s sin sesión: 401", async (ruta, manejador) => {
    expect((await manejador(peticion(ruta))).status).toBe(401);
  });

  it.each(rutas)("%s con un responsable: 403 y nada cambia", async (ruta, manejador) => {
    sesion.actual = { perfil: { id: "irene", rol: "responsable" } };
    expect((await manejador(peticion(ruta))).status).toBe(403);
    expect(datos.filas.every((f) => f.estado === "pendiente")).toBe(true);
    expect(datos.reinicios).toEqual([]);
  });

  it("rechaza una petición que viene de otra web", async () => {
    sesion.actual = admin;
    const r = await clasificar(peticion("/api/clasificar", { cabeceras: { origin: "https://malo.example" } }));
    expect(r.status).toBe(403);
  });

  it("rechaza un cuerpo que no es JSON (un formulario de otra web)", async () => {
    sesion.actual = admin;
    const r = await clasificar(peticion("/api/clasificar", { cabeceras: { "content-type": "text/plain" } }));
    expect(r.status).toBe(415);
  });

  it("el admin clasifica un lote", async () => {
    sesion.actual = admin;
    const r = await clasificar(peticion("/api/clasificar"));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ lote: { clasificados: 2 }, estado: { clasificados: 2 } });
  });

  it("el admin importa un archivo subido; uno demasiado grande da 413 y uno roto 400", async () => {
    sesion.actual = admin;
    const correo = { id: "N-1", received_at: "2026-03-01T09:00:00Z", from_name: "A", from_email: "a@b.example", subject: "S", body: "B" };
    const bueno = await importar(peticion("/api/importar", { cuerpo: JSON.stringify([correo]) }));
    expect(bueno.status).toBe(200);
    expect(await bueno.json()).toMatchObject({ leidos: 1, nuevos: 1 });
    expect((await importar(peticion("/api/importar", { cuerpo: "x".repeat(1_000_001) }))).status).toBe(413);
    expect((await importar(peticion("/api/importar", { cuerpo: "[" }))).status).toBe(400);
  });

  it("un error interno no devuelve detalles", async () => {
    sesion.actual = admin;
    datos.fallarEstado = true;
    const r = await clasificar(peticion("/api/clasificar"));
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toContain("sin estado");
  });
});
