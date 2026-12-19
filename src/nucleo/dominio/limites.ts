// Topes configurables por entorno. Una variable mal escrita falla al arrancar, no a medio uso.
export type LimitesImportacion = {
  maxBytes: number;
  maxCorreos: number;
  maxCuerpo: number;
};

export type Topes = {
  importacion: LimitesImportacion;
  altasManualesPorMinuto: number;
  llamadasLlmPorMinuto: number;
};

export const TOPES_POR_DEFECTO: Topes = {
  importacion: { maxBytes: 1_000_000, maxCorreos: 500, maxCuerpo: 20_000 },
  altasManualesPorMinuto: 5,
  llamadasLlmPorMinuto: 30,
};

// La tabla `tickets` rechaza cuerpos de más de 100.000 caracteres: un tope mayor abortaría el lote entero.
export const MAX_CUERPO_BASE_DE_DATOS = 100_000;

type Entorno = Readonly<Record<string, string | undefined>>;

function entero(entorno: Entorno, nombre: string, porDefecto: number, maximo?: number): number {
  const crudo = entorno[nombre]?.trim();
  if (!crudo) return porDefecto;
  const valor = Number(crudo);
  if (!Number.isSafeInteger(valor) || valor < 1) {
    throw new Error(`${nombre} debe ser un número entero mayor que 0.`);
  }
  if (maximo !== undefined && valor > maximo) {
    throw new Error(`${nombre} no puede pasar de ${maximo}.`);
  }
  return valor;
}

export function leerTopes(entorno: Entorno): Topes {
  const d = TOPES_POR_DEFECTO;
  return {
    importacion: {
      maxBytes: entero(entorno, "MAX_IMPORT_BYTES", d.importacion.maxBytes),
      maxCorreos: entero(entorno, "MAX_IMPORT_EMAILS", d.importacion.maxCorreos),
      maxCuerpo: entero(entorno, "MAX_BODY_CHARS", d.importacion.maxCuerpo, MAX_CUERPO_BASE_DE_DATOS),
    },
    altasManualesPorMinuto: entero(entorno, "MAX_MANUAL_PER_MINUTE", d.altasManualesPorMinuto),
    llamadasLlmPorMinuto: entero(entorno, "LLM_REQUESTS_PER_MINUTE", d.llamadasLlmPorMinuto),
  };
}
