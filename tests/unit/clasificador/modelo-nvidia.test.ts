import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { crearModeloLLM, leerConfigNvidia } from "@/adaptadores/nvidia/modelo-nvidia";
import { INSTRUCCIONES } from "@/nucleo/dominio/prompt";
import type { PeticionModelo } from "@/nucleo/puertos";
import { respuesta } from "./ayudas";

type Hacer = ConstructorParameters<typeof MockLanguageModelV4>[0];
type DoGenerate = NonNullable<Hacer>["doGenerate"];

const uso = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
};

function textoOk(texto: string): DoGenerate {
  return async () => ({
    content: [{ type: "text", text: texto }],
    finishReason: { unified: "stop", raw: undefined },
    usage: uso,
    warnings: [],
  });
}

function montar(doGenerate: DoGenerate) {
  const principal = new MockLanguageModelV4({ doGenerate });
  const reserva = new MockLanguageModelV4({ doGenerate });
  const llm = crearModeloLLM({
    principal: { nombre: "nvidia/principal", modelo: principal },
    reserva: { nombre: "nvidia/reserva", modelo: reserva },
  });
  return { llm, principal, reserva };
}

function peticion(cambios: Partial<PeticionModelo> = {}): PeticionModelo {
  return { rol: "principal", razonamiento: "ninguno", instrucciones: INSTRUCCIONES, entrada: "<correo>x</correo>", señal: AbortSignal.timeout(5_000), ...cambios };
}

describe("adaptador de NVIDIA", () => {
  it("una respuesta que cumple el esquema se devuelve con modelo y tokens", async () => {
    const { llm } = montar(textoOk(JSON.stringify(respuesta())));
    const r = await llm.consultar(peticion());
    expect(r).toEqual({ ok: true, respuesta: respuesta(), modelo: "nvidia/principal", tokens: { entrada: 10, salida: 5 } });
  });

  it("usa el modelo de reserva cuando se le pide", async () => {
    const { llm, principal, reserva } = montar(textoOk(JSON.stringify(respuesta())));
    const r = await llm.consultar(peticion({ rol: "reserva" }));
    expect(r.modelo).toBe("nvidia/reserva");
    expect(principal.doGenerateCalls).toHaveLength(0);
    expect(reserva.doGenerateCalls).toHaveLength(1);
  });

  it("una respuesta fuera del esquema es un error de formato", async () => {
    const { llm } = montar(textoOk(JSON.stringify({ ...respuesta(), categoria: "ventas" })));
    expect(await llm.consultar(peticion())).toEqual({ ok: false, error: { tipo: "formato" }, modelo: "nvidia/principal" });
  });

  it("un texto que no es JSON es un error de formato", async () => {
    const { llm } = montar(textoOk("No puedo ayudar con eso"));
    const r = await llm.consultar(peticion());
    expect(!r.ok && r.error.tipo).toBe("formato");
  });

  it("un 429 es «límite» y se hace una sola llamada (sin reintentos del SDK)", async () => {
    const { llm, principal } = montar(async () => {
      throw new APICallError({ message: "Too many requests sk-secreta", url: "https://x", requestBodyValues: { texto: "cuerpo del correo" }, statusCode: 429, isRetryable: true });
    });
    const r = await llm.consultar(peticion());
    expect(r).toEqual({ ok: false, error: { tipo: "limite", estado: 429 }, modelo: "nvidia/principal" });
    expect(principal.doGenerateCalls).toHaveLength(1);
  });

  it("un 500 es «sin respuesta» y el error no filtra ni la clave ni el correo", async () => {
    const { llm } = montar(async () => {
      throw new APICallError({ message: "boom sk-secreta", url: "https://x", requestBodyValues: { texto: "cuerpo del correo" }, statusCode: 500, responseBody: "cuerpo del correo" });
    });
    const r = await llm.consultar(peticion());
    expect(!r.ok && r.error).toEqual({ tipo: "sin_respuesta", estado: 500 });
    expect(JSON.stringify(r)).not.toMatch(/sk-secreta|cuerpo del correo/);
  });

  it("una excepción cualquiera es «sin respuesta»", async () => {
    const { llm } = montar(async () => {
      throw new Error("fallo de red");
    });
    const r = await llm.consultar(peticion());
    expect(!r.ok && r.error.tipo).toBe("sin_respuesta");
  });

  it("una señal ya cancelada es «tiempo agotado»", async () => {
    const { llm } = montar(async ({ abortSignal }) => {
      abortSignal?.throwIfAborted();
      throw new Error("no debería llegar");
    });
    const señal = AbortSignal.abort();
    const r = await llm.consultar(peticion({ señal }));
    expect(!r.ok && r.error.tipo).toBe("tiempo_agotado");
  });

  it("envía temperatura 0, esquema JSON y el razonamiento apagado salvo en la segunda opinión", async () => {
    const { llm, principal } = montar(textoOk(JSON.stringify(respuesta())));
    await llm.consultar(peticion());
    await llm.consultar(peticion({ razonamiento: "profundo" }));
    const [normal, profundo] = principal.doGenerateCalls;
    expect(normal?.temperature).toBe(0);
    expect(normal?.responseFormat?.type).toBe("json");
    expect(normal?.providerOptions).toEqual({ nvidia: { chat_template_kwargs: { enable_thinking: false } } });
    expect(profundo?.providerOptions).toEqual({ nvidia: { chat_template_kwargs: { enable_thinking: true } } });
    expect(profundo?.maxOutputTokens ?? 0).toBeGreaterThan(normal?.maxOutputTokens ?? 0);
  });

  it("las instrucciones y el correo van separados", async () => {
    const { llm, principal } = montar(textoOk(JSON.stringify(respuesta())));
    await llm.consultar(peticion({ entrada: "<correo>hola</correo>" }));
    const llamada = principal.doGenerateCalls[0];
    expect(JSON.stringify(llamada?.prompt)).toContain("<correo>hola</correo>");
    expect(llamada?.prompt[0]?.role).toBe("system");
  });
});

describe("configuración", () => {
  it("falla con un mensaje claro si faltan modelos o clave, sin imprimir valores", () => {
    expect(() => leerConfigNvidia({ NVIDIA_API_KEY: "nvapi-secreta", LLM_MODEL: "", LLM_FALLBACK_MODEL: undefined })).toThrowError(
      /LLM_MODEL, LLM_FALLBACK_MODEL/,
    );
    try {
      leerConfigNvidia({ LLM_MODEL: "a", LLM_FALLBACK_MODEL: "b" });
    } catch (e) {
      expect(String(e)).toMatch(/NVIDIA_API_KEY/);
    }
  });

  it("lee las variables y permite sobreescribir los modelos", () => {
    const entorno = { NVIDIA_API_KEY: "k", LLM_MODEL: "a", LLM_FALLBACK_MODEL: "b" };
    expect(leerConfigNvidia(entorno)).toMatchObject({ modeloPrincipal: "a", modeloReserva: "b" });
    expect(leerConfigNvidia({ NVIDIA_API_KEY: "k" }, { principal: "x", reserva: "y" })).toMatchObject({ modeloPrincipal: "x", modeloReserva: "y" });
  });
});
