import type { RespuestaModelo } from "./dominio/clasificacion";

export type Tokens = { entrada: number; salida: number };

export type RolModelo = "principal" | "reserva";

export type TipoErrorModelo = "tiempo_agotado" | "limite" | "sin_respuesta" | "formato";

// Nunca lleva texto del proveedor: podría contener la clave o el correo.
// esperaMs: lo que pide esperar el proveedor cuando ha llegado a su límite.
export type ErrorModelo = { tipo: TipoErrorModelo; estado?: number; esperaMs?: number };

export type PeticionModelo = {
  rol: RolModelo;
  // «profundo» solo lo usa la segunda opinión
  razonamiento: "ninguno" | "profundo";
  instrucciones: string;
  entrada: string;
  señal: AbortSignal;
};

export type RespuestaLLM =
  | { ok: true; respuesta: RespuestaModelo; modelo: string; tokens: Tokens }
  | { ok: false; error: ErrorModelo; modelo: string };

// Una llamada al modelo. Nunca lanza: el adaptador traduce sus fallos a `ErrorModelo`
// y comprueba la respuesta contra `RespuestaModeloSchema` antes de devolverla.
export type ModeloLLM = {
  consultar(peticion: PeticionModelo): Promise<RespuestaLLM>;
};

// Reparte el límite de peticiones por minuto entre todas las llamadas (y todas las pestañas).
export type Turnos = {
  // Espera hasta que toca. Devuelve false si la señal se cancela antes.
  esperarTurno(señal: AbortSignal): Promise<boolean>;
};

