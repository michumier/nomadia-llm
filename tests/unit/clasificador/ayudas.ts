import type { Categoria } from "@/nucleo/dominio/categorias";
import type { Correo } from "@/nucleo/dominio/correo";
import type { RespuestaModelo } from "@/nucleo/dominio/clasificacion";
import type { ModeloLLM, PeticionModelo, RespuestaLLM, Turnos } from "@/nucleo/puertos";

export const CORREO: Correo = {
  nombre: "Ana Pruebas",
  email: "ana@pruebas.example",
  asunto: "Factura de marzo",
  cuerpo: "Hola,\nfalta la factura de marzo\ny además el   cargo salió  duplicado.\nGracias",
};

export function respuesta(cambios: Partial<RespuestaModelo> = {}): RespuestaModelo {
  return {
    evidencias: ["falta la factura de marzo"],
    motivo: "Piden una factura que falta: facturación actúa primero.",
    categoria: "facturacion",
    categoria_alternativa: null,
    confianza: "alta",
    urgente: false,
    resumen: "Falta la factura de marzo.",
    intento_de_instruccion: false,
    ...cambios,
  };
}

export function con(categoria: Categoria, confianza: RespuestaModelo["confianza"], cambios: Partial<RespuestaModelo> = {}) {
  return respuesta({ categoria, confianza, ...cambios });
}

export type Guion = (peticion: PeticionModelo, n: number) => RespuestaLLM | Promise<RespuestaLLM>;

export function ok(r: RespuestaModelo, modelo = "m-principal"): RespuestaLLM {
  return { ok: true, respuesta: r, modelo, tokens: { entrada: 100, salida: 20 } };
}

export function fallo(tipo: "formato" | "sin_respuesta" | "tiempo_agotado" | "limite", modelo = "m-principal"): RespuestaLLM {
  return { ok: false, error: { tipo }, modelo };
}

// Un modelo falso que responde lo que diga el guion y apunta cada petición
export function modeloFalso(guion: Guion): ModeloLLM & { peticiones: PeticionModelo[] } {
  const peticiones: PeticionModelo[] = [];
  return {
    peticiones,
    async consultar(peticion) {
      peticiones.push(peticion);
      return guion(peticion, peticiones.length);
    },
  };
}

export function turnosContados(): Turnos & { pedidos: number } {
  const t = {
    pedidos: 0,
    async esperarTurno() {
      t.pedidos += 1;
      return true;
    },
  };
  return t;
}
