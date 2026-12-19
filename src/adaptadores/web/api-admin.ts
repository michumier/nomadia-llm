import { obtenerSesion, type Sesion } from "@/adaptadores/supabase/sesion";

export function json(cuerpo: unknown, estado = 200): Response {
  return Response.json(cuerpo, { status: estado, headers: { "Cache-Control": "no-store" } });
}

export function errorJson(estado: number, codigo: string, mensaje: string): Response {
  return json({ error: codigo, mensaje }, estado);
}

// El navegador manda Origin en las peticiones que cambian algo. Se compara con Host, el nombre con el que se
// abrió la web. Un Origin «null» o ilegible no es de aquí.
function mismoOrigen(request: Request): boolean {
  const origen = request.headers.get("origin");
  if (!origen) return true;
  return URL.canParse(origen) && new URL(origen).host === request.headers.get("host");
}

// Toda ruta de administración comprueba sesión y rol por su cuenta (el proxy no es la seguridad).
// Una petición con cookies debe venir de esta misma web y con cuerpo JSON: un formulario de otra
// web no puede enviar ninguna de las dos cosas.
export async function exigirAdminApi(
  request: Request,
  opciones: { cuerpoJson: boolean },
): Promise<{ ok: true; sesion: Sesion } | { ok: false; respuesta: Response }> {
  if (!mismoOrigen(request)) {
    return { ok: false, respuesta: errorJson(403, "origen", "Petición no permitida.") };
  }
  const sesion = await obtenerSesion();
  if (!sesion) return { ok: false, respuesta: errorJson(401, "sin_sesion", "Inicia sesión.") };
  if (sesion.perfil.rol !== "admin") {
    return { ok: false, respuesta: errorJson(403, "no_admin", "Solo el administrador puede hacer esto.") };
  }
  if (opciones.cuerpoJson && !(request.headers.get("content-type") ?? "").startsWith("application/json")) {
    return { ok: false, respuesta: errorJson(415, "tipo", "El cuerpo debe ser JSON.") };
  }
  return { ok: true, sesion };
}

// Lee el cuerpo sin pasar de `maxBytes`: la cabecera Content-Length puede faltar o mentir.
export async function leerCuerpoLimitado(request: Request, maxBytes: number): Promise<string | "demasiado_grande"> {
  const declarado = Number(request.headers.get("content-length") ?? 0);
  if (declarado > maxBytes) return "demasiado_grande";
  if (!request.body) return "";
  const lector = request.body.getReader();
  const trozos: Uint8Array[] = [];
  let leidos = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    leidos += value.byteLength;
    if (leidos > maxBytes) {
      await lector.cancel();
      return "demasiado_grande";
    }
    trozos.push(value);
  }
  return Buffer.concat(trozos).toString("utf8");
}
