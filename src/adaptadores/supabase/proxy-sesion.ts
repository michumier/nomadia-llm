import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { rutaInicial, rutaPermitida } from "@/nucleo/dominio/acceso";
import { OPCIONES_COOKIE } from "./cookies";
import type { Database } from "./database.types";
import { clavePublica, urlSupabase } from "./entorno";
import { leerPerfil, type Perfil } from "./perfil";

// Refresca la sesión y redirige por rol. No es la seguridad: cada página, acción y ruta
// comprueba la sesión por su cuenta, y los datos los protege RLS.
export async function actualizarSesion(request: NextRequest): Promise<NextResponse> {
  let respuesta = NextResponse.next({ request });

  const supabase = createServerClient<Database>(urlSupabase(), clavePublica(), {
    cookieOptions: OPCIONES_COOKIE,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (aEscribir, cabeceras) => {
        for (const { name, value } of aEscribir) {
          request.cookies.set(name, value);
        }
        respuesta = NextResponse.next({ request });
        for (const { name, value, options } of aEscribir) {
          respuesta.cookies.set(name, value, options);
        }
        for (const [nombre, valor] of Object.entries(cabeceras)) {
          respuesta.headers.set(nombre, valor);
        }
      },
    },
  });

  // Una redirección debe llevar las cookies renovadas, o el navegador pierde la sesión nueva
  const redirigir = (ruta: string): NextResponse => {
    const destino = NextResponse.redirect(new URL(ruta, request.url));
    for (const cookie of respuesta.cookies.getAll()) {
      destino.cookies.set(cookie);
    }
    respuesta.headers.forEach((valor, nombre) => {
      if (nombre === "cache-control" || nombre === "expires" || nombre === "pragma") {
        destino.headers.set(nombre, valor);
      }
    });
    return destino;
  };

  const ruta = request.nextUrl.pathname;
  let perfil: Perfil | null = null;
  try {
    const { data } = await supabase.auth.getClaims();
    perfil = data ? await leerPerfil(supabase, data.claims.sub) : null;
  } catch (error) {
    // Si Supabase no responde, el proxy no tumba la web: deja pasar y cada página comprueba la sesión
    // por su cuenta (y /login sigue abriendo).
    console.error("El proxy no pudo comprobar la sesión:", error);
    return respuesta;
  }

  // Las rutas /api responden por sí mismas con 401/403; aquí solo se renueva la sesión
  if (ruta.startsWith("/api/")) {
    return respuesta;
  }
  if (ruta === "/login") {
    // Solo al abrir la página: un POST del formulario de login debe llegar a su acción
    const abre = request.method === "GET" || request.method === "HEAD";
    return perfil && abre ? redirigir(rutaInicial(perfil.rol)) : respuesta;
  }
  if (!perfil) {
    return redirigir("/login");
  }
  if (ruta === "/" || !rutaPermitida(perfil.rol, ruta)) {
    return redirigir(rutaInicial(perfil.rol));
  }
  return respuesta;
}
