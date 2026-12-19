import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { APICallError, NoObjectGeneratedError, Output, generateText, type LanguageModel } from "ai";
import { RespuestaModeloSchema } from "@/nucleo/dominio/clasificacion";
import type { ErrorModelo, ModeloLLM, PeticionModelo, RolModelo } from "@/nucleo/puertos";

const URL_NVIDIA = "https://integrate.api.nvidia.com/v1";
// El JSON de respuesta cabe de sobra; con razonamiento a fondo, el razonamiento gasta tokens de este tope
const MAX_TOKENS_SALIDA = 800;
const MAX_TOKENS_SALIDA_PROFUNDO = 4_000;

export type ConfigNvidia = {
  apiKey: string;
  modeloPrincipal: string;
  modeloReserva: string;
  baseURL?: string;
  maxTokensSalida?: number;
};

export type Entorno = Readonly<Record<string, string | undefined>>;

// Falla pronto y con un mensaje claro si falta algo de configuración. Nunca imprime los valores.
export function leerConfigNvidia(
  entorno: Entorno,
  sobreescribir: { principal?: string; reserva?: string } = {},
): ConfigNvidia {
  const apiKey = entorno.NVIDIA_API_KEY?.trim();
  const modeloPrincipal = (sobreescribir.principal ?? entorno.LLM_MODEL)?.trim();
  const modeloReserva = (sobreescribir.reserva ?? entorno.LLM_FALLBACK_MODEL)?.trim();
  const faltan = [
    !apiKey && "NVIDIA_API_KEY",
    !modeloPrincipal && "LLM_MODEL",
    !modeloReserva && "LLM_FALLBACK_MODEL",
  ].filter(Boolean);
  if (!apiKey || !modeloPrincipal || !modeloReserva) {
    throw new Error(`Falta configuración del modelo: ${faltan.join(", ")}. Defínelas en .env.local o en el entorno.`);
  }
  return { apiKey, modeloPrincipal, modeloReserva, baseURL: entorno.LLM_BASE_URL?.trim() || undefined };
}

export type ModelosPorRol = Record<RolModelo, { nombre: string; modelo: LanguageModel }>;

// Retry-After en segundos; si no viene o es una fecha, decide clasificarCorreo
function leerEspera(cabeceras: Record<string, string> | undefined): number | undefined {
  const segundos = Number(cabeceras?.["retry-after"]);
  return Number.isFinite(segundos) && segundos > 0 ? segundos * 1000 : undefined;
}

function traducirError(error: unknown, señal: AbortSignal): ErrorModelo {
  if (señal.aborted) return { tipo: "tiempo_agotado" };
  if (APICallError.isInstance(error)) {
    if (error.statusCode === 429) return { tipo: "limite", estado: 429, esperaMs: leerEspera(error.responseHeaders) };
    return { tipo: "sin_respuesta", estado: error.statusCode };
  }
  if (NoObjectGeneratedError.isInstance(error)) return { tipo: "formato" };
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return { tipo: "tiempo_agotado" };
  }
  return { tipo: "sin_respuesta" };
}

// Separado de la creación del proveedor para poder probarlo con el modelo simulado del AI SDK.
export function crearModeloLLM(modelos: ModelosPorRol, maxTokensSalida = MAX_TOKENS_SALIDA): ModeloLLM {
  return {
    async consultar(peticion: PeticionModelo) {
      const { nombre, modelo } = modelos[peticion.rol];
      const profundo = peticion.razonamiento === "profundo";
      try {
        const { output, usage } = await generateText({
          model: modelo,
          output: Output.object({ schema: RespuestaModeloSchema }),
          instructions: peticion.instrucciones,
          prompt: peticion.entrada,
          temperature: 0,
          maxOutputTokens: profundo ? Math.max(maxTokensSalida, MAX_TOKENS_SALIDA_PROFUNDO) : maxTokensSalida,
          // Los reintentos los lleva clasificarCorreo: si se sumaran, una avería multiplicaría las llamadas
          maxRetries: 0,
          abortSignal: peticion.señal,
          providerOptions: { nvidia: { chat_template_kwargs: { enable_thinking: profundo } } },
        });
        return {
          ok: true as const,
          respuesta: output,
          modelo: nombre,
          tokens: { entrada: usage.inputTokens ?? 0, salida: usage.outputTokens ?? 0 },
        };
      } catch (error) {
        return { ok: false as const, error: traducirError(error, peticion.señal), modelo: nombre };
      }
    },
  };
}

export function crearModeloNvidia(config: ConfigNvidia): ModeloLLM {
  const nvidia = createOpenAICompatible({
    name: "nvidia",
    baseURL: config.baseURL ?? URL_NVIDIA,
    apiKey: config.apiKey,
    // Sin esto el SDK pide «un JSON» en vez de enviar el esquema completo
    supportsStructuredOutputs: true,
  });
  return crearModeloLLM(
    {
      principal: { nombre: config.modeloPrincipal, modelo: nvidia(config.modeloPrincipal) },
      reserva: { nombre: config.modeloReserva, modelo: nvidia(config.modeloReserva) },
    },
    config.maxTokensSalida,
  );
}
