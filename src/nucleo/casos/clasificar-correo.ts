import { normalizarRespuesta, type Clasificacion } from "../dominio/clasificacion";
import type { Correo } from "../dominio/correo";
import { decidirPorMayoria, requiereRevision, type OrigenVoto, type Voto } from "../dominio/decision";
import { INSTRUCCIONES, PROMPT_VERSION, construirEntrada } from "../dominio/prompt";
import type { ErrorModelo, ModeloLLM, PeticionModelo, RespuestaLLM, RolModelo, Tokens, TipoErrorModelo, Turnos } from "../puertos";

export type OpcionesClasificar = {
  // Tiempo máximo de cada llamada
  intentoMs: number;
  // Tiempo máximo de la primera: si el principal se cuelga, se pasa pronto al de reserva
  primerIntentoMs?: number;
  // Tiempo máximo de todo el correo, segunda opinión incluida
  presupuestoMs: number;
};

export const OPCIONES_POR_DEFECTO: OpcionesClasificar = { primerIntentoMs: 15_000, intentoMs: 25_000, presupuestoMs: 100_000 };

export type DependenciasClasificar = {
  modelo: ModeloLLM;
  turnos: Turnos;
};

export type ResultadoClasificado = {
  clasificacion: Clasificacion;
  requiereRevision: boolean;
  // Modelo de la respuesta de la que salen motivo, resumen y evidencias
  modelo: string;
  versionPrompt: string;
  duracionMs: number;
  // Llamadas hasta tener la primera respuesta válida
  intentos: number;
  // Llamadas totales, segunda opinión incluida
  llamadas: number;
  votos: Voto[];
  tokens: Tokens;
};

export type FalloClasificar = {
  tipo: TipoErrorModelo;
  mensaje: string;
};

export type ResultadoClasificar =
  | { ok: true; resultado: ResultadoClasificado }
  | { ok: false; error: FalloClasificar; intentos: number; duracionMs: number; versionPrompt: string };

const MENSAJES: Record<TipoErrorModelo, string> = {
  tiempo_agotado: "El modelo no respondió a tiempo",
  limite: "El proveedor del modelo ha alcanzado su límite de peticiones",
  sin_respuesta: "El modelo no respondió",
  formato: "La respuesta del modelo no cumple el esquema",
};

// Principal, principal otra vez y reserva. Los reintentos del SDK están apagados: los llevamos aquí.
const SECUENCIA: readonly RolModelo[] = ["principal", "principal", "reserva"];

// Tras un «límite alcanzado», repetir al instante solo gasta turnos. Entre 1 y 20 s para que quepa en el presupuesto.
const ESPERA_LIMITE_MS = 5_000;
const ESPERA_LIMITE_MAX_MS = 20_000;

function esperar(ms: number, señal: AbortSignal): Promise<void> {
  return new Promise((listo) => {
    if (señal.aborted) return listo();
    const fin = () => {
      clearTimeout(reloj);
      señal.removeEventListener("abort", fin);
      listo();
    };
    const reloj = setTimeout(fin, ms);
    señal.addEventListener("abort", fin, { once: true });
  });
}

export async function clasificarCorreo(
  dependencias: DependenciasClasificar,
  correo: Correo,
  opciones: OpcionesClasificar = OPCIONES_POR_DEFECTO,
): Promise<ResultadoClasificar> {
  const inicio = performance.now();
  const presupuesto = AbortSignal.timeout(opciones.presupuestoMs);
  const entrada = construirEntrada(correo);
  let llamadas = 0;
  let tokens: Tokens = { entrada: 0, salida: 0 };

  // Cada llamada pide turno antes: también los reintentos y la segunda opinión.
  async function llamar(rol: RolModelo, razonamiento: PeticionModelo["razonamiento"], tope = opciones.intentoMs): Promise<RespuestaLLM> {
    try {
      if (!(await dependencias.turnos.esperarTurno(presupuesto))) {
        return { ok: false, error: { tipo: "tiempo_agotado" }, modelo: rol };
      }
      llamadas += 1;
      const respuesta = await dependencias.modelo.consultar({
        rol,
        razonamiento,
        instrucciones: INSTRUCCIONES,
        entrada,
        señal: AbortSignal.any([presupuesto, AbortSignal.timeout(tope)]),
      });
      if (respuesta.ok) tokens = { entrada: tokens.entrada + respuesta.tokens.entrada, salida: tokens.salida + respuesta.tokens.salida };
      return respuesta;
    } catch {
      // Los puertos no deberían lanzar, pero este caso de uso promete no hacerlo: un fallo suelto es «sin respuesta»
      return { ok: false, error: { tipo: "sin_respuesta" }, modelo: rol };
    }
  }

  const duracion = () => Math.round(performance.now() - inicio);

  let ultimoError: ErrorModelo = { tipo: "tiempo_agotado" };
  let primera: Voto | null = null;
  let rolPrimera: RolModelo = "principal";
  let rolAnterior: RolModelo | null = null;
  let intentos = 0;
  for (const rol of SECUENCIA) {
    // Si el modelo se ha quedado colgado, no se repite: se pasa al de reserva
    if (ultimoError.tipo === "tiempo_agotado" && rol === rolAnterior) continue;
    // Solo se espera para repetir el mismo modelo: el de reserva tiene su propio límite
    if (ultimoError.tipo === "limite" && rol === rolAnterior) {
      const pedida = ultimoError.esperaMs ?? ESPERA_LIMITE_MS;
      await esperar(Math.min(Math.max(pedida, 1_000), ESPERA_LIMITE_MAX_MS), presupuesto);
    }
    if (presupuesto.aborted) break;
    rolAnterior = rol;
    intentos += 1;
    const llamada = await llamar(rol, "ninguno", intentos === 1 ? Math.min(opciones.primerIntentoMs ?? opciones.intentoMs, opciones.intentoMs) : undefined);
    if (llamada.ok) {
      primera = voto("primera", llamada.modelo, llamada.respuesta, correo);
      rolPrimera = rol;
      break;
    }
    ultimoError = llamada.error;
  }

  if (!primera) {
    return {
      ok: false,
      error: { tipo: ultimoError.tipo, mensaje: MENSAJES[ultimoError.tipo] },
      intentos,
      duracionMs: duracion(),
      versionPrompt: PROMPT_VERSION,
    };
  }

  const votos: [Voto, ...Voto[]] = [primera];
  let clasificacion = primera.clasificacion;
  let base = primera;

  if (primera.clasificacion.confianza === "baja") {
    // Dos preguntas distintas en paralelo: repetir la misma con temperatura 0 daría casi siempre lo mismo
    // (por eso, si ya contestó el de reserva, también a él se le pide razonar a fondo)
    const segundas = await Promise.all([
      llamar("principal", "profundo").then((r) => ({ r, origen: "segunda_principal" as const })),
      llamar("reserva", rolPrimera === "reserva" ? "profundo" : "ninguno").then((r) => ({ r, origen: "segunda_reserva" as const })),
    ]);
    for (const { r, origen } of segundas) {
      if (r.ok) votos.push(voto(origen, r.modelo, r.respuesta, correo));
    }
    ({ clasificacion, base } = decidirPorMayoria(votos));
  }

  return {
    ok: true,
    resultado: {
      clasificacion,
      requiereRevision: requiereRevision(clasificacion),
      modelo: base.modelo,
      versionPrompt: PROMPT_VERSION,
      duracionMs: duracion(),
      intentos,
      llamadas,
      votos,
      tokens,
    },
  };
}

function voto(origen: OrigenVoto, modelo: string, respuesta: Extract<RespuestaLLM, { ok: true }>["respuesta"], correo: Correo): Voto {
  return { origen, modelo, clasificacion: normalizarRespuesta(respuesta, correo) };
}
