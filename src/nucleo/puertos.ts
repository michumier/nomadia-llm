import type { ResultadoClasificado } from "./casos/clasificar-correo";
import type { RespuestaModelo } from "./dominio/clasificacion";
import type { EstadoCola } from "./dominio/cola";
import type { Correo } from "./dominio/correo";
import type { CorreoEntrante } from "./dominio/importacion";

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

// La cola de tickets: lo que la app necesita de la base, sin saber que es Supabase.
export type FilaImportada = { idExterno: string; resultado: "nuevo" | "repetido" | "distinto" };

export type TicketReservado = {
  id: string;
  // Identifica esta reserva: si caducó y otro lote lo recogió, guardar con este valor no hace nada
  reserva: string;
  correo: Correo;
};

export type ResultadoAltaManual = { ok: true; id: string } | { ok: false; motivo: "demasiadas_altas" };

export type ColaTickets = {
  importar(correos: readonly CorreoEntrante[]): Promise<FilaImportada[]>;
  // Todo o nada: borra lo importado (y las altas manuales si se pide) e inserta la lista
  reiniciar(correos: readonly CorreoEntrante[], borrarManuales: boolean): Promise<FilaImportada[]>;
  // El adminId ya viene comprobado por el servidor
  crearManual(correo: Correo, adminId: string, topePorMinuto: number): Promise<ResultadoAltaManual>;
  // Con `ticket` reserva ese (Reintentar): empieza un ciclo nuevo de reintentos
  reclamar(cuantos: number, ticket?: string): Promise<TicketReservado[]>;
  // false = la reserva ya no es de este lote: la respuesta tardía se ignora
  guardar(ticket: TicketReservado, resultado: ResultadoClasificado): Promise<boolean>;
  marcarFallido(ticket: TicketReservado, error: string): Promise<boolean>;
  estado(): Promise<EstadoCola>;
};
