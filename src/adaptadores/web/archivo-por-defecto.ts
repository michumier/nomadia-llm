import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";

// Los correos que vienen con el repositorio. next.config.ts lo incluye en las funciones que lo leen.
// La ruta va escrita aquí, sin parámetros, para que Next sepa qué archivo incluir (y solo ese).
export function leerArchivoPorDefecto(): Promise<string> {
  return readFile(path.join(process.cwd(), "data", "emails.json"), "utf8");
}
