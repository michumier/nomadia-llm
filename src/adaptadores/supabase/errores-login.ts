// Traduce el error de Supabase Auth (o una excepción de red) a un mensaje para la persona.
// Se recibe de forma estructural para poder probarlo sin crear errores reales del SDK.
export type ErrorAuth = {
  readonly name?: string;
  readonly status?: number;
  readonly code?: string;
};

export const MENSAJES_LOGIN = {
  credenciales: "Correo o contraseña incorrectos.",
  demasiadosIntentos: "Demasiados intentos seguidos. Espera un minuto y vuelve a probar.",
  conexion: "No se pudo conectar con el servidor de acceso. Inténtalo de nuevo en unos segundos.",
  generico: "No se pudo iniciar sesión. Inténtalo de nuevo.",
} as const;

export function mensajeDeErrorLogin(error: ErrorAuth): string {
  if (error.status === 429 || error.code === "over_request_rate_limit") {
    return MENSAJES_LOGIN.demasiadosIntentos;
  }
  // Sin respuesta (status 0 / error de red) o con el servicio caído
  if (error.name === "AuthRetryableFetchError" || error.status === 0 || (error.status ?? 0) >= 500) {
    return MENSAJES_LOGIN.conexion;
  }
  // El mismo mensaje para correo desconocido y contraseña errónea: no se revela qué cuentas existen
  if (error.code === "invalid_credentials" || error.status === 400) {
    return MENSAJES_LOGIN.credenciales;
  }
  return MENSAJES_LOGIN.generico;
}
