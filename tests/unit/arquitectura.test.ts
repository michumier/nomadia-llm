import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function archivos(carpeta: string): string[] {
  return readdirSync(carpeta).flatMap((nombre) => {
    const ruta = join(carpeta, nombre);
    return statSync(ruta).isDirectory() ? archivos(ruta) : [ruta];
  });
}

function importaciones(ruta: string): string[] {
  const texto = readFileSync(ruta, "utf8");
  return [...texto.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1] ?? "");
}

const codigo = archivos("src").filter((f) => /\.(ts|tsx)$/.test(f));

describe("límites de la arquitectura", () => {
  it("nada de src/ importa eval/ (las etiquetas solo las lee el script de evaluación)", () => {
    const infractores = codigo.filter((f) => importaciones(f).some((i) => /(^|\/)eval(\/|$)/.test(i)));
    expect(infractores).toEqual([]);
  });

  it("src/nucleo no importa Next, React, Supabase ni el AI SDK", () => {
    const prohibido = /^(next|react|react-dom|@supabase\/|ai$|@ai-sdk\/)/;
    const infractores = codigo
      .filter((f) => f.replaceAll("\\", "/").startsWith("src/nucleo/"))
      .filter((f) => importaciones(f).some((i) => prohibido.test(i) || i.includes("/adaptadores/")));
    expect(infractores).toEqual([]);
  });

  it("la clave secreta de Supabase no se lee en código de cliente", () => {
    const infractores = codigo.filter(
      (f) => readFileSync(f, "utf8").includes("SUPABASE_SECRET_KEY") && !f.replaceAll("\\", "/").endsWith("src/adaptadores/supabase/cliente-servicio.ts"),
    );
    expect(infractores).toEqual([]);
  });

  it("el módulo que usa la clave secreta lleva «server-only»", () => {
    expect(readFileSync("src/adaptadores/supabase/cliente-servicio.ts", "utf8")).toContain('import "server-only"');
  });
});
