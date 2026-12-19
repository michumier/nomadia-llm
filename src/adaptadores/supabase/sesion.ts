import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { cache } from "react";
import { redirect } from "next/navigation";
import { rutaInicial, type Rol } from "@/nucleo/dominio/acceso";
import type { Database } from "./database.types";
import { OPCIONES_COOKIE } from "./cookies";
import { clavePublica, urlSupabase } from "./entorno";
import { leerPerfil, type Perfil } from "./perfil";

// Cliente con la sesión de quien hace la petición: lo que lee pasa por RLS.
export async function crearClienteServidor(): Promise<SupabaseClient<Database>> {
  const almacen = await cookies();
  return createServerClient<Database>(urlSupabase(), clavePublica(), {
    cookieOptions: OPCIONES_COOKIE,
    cookies: {
      getAll: () => almacen.getAll(),
      setAll: (aEscribir) => {
        try {
          for (const { name, value, options } of aEscribir) {
            almacen.set(name, value, options);
          }
        } catch {
          // Un Server Component no puede escribir cookies: no pasa nada, proxy.ts ya refresca la sesión.
        }
      },
    },
  });
}

export type Sesion = {
  readonly supabase: SupabaseClient<Database>;
  readonly perfil: Perfil;
};

// getClaims verifica la firma del JWT de la cookie: en local con la clave compartida (preguntando a Auth)
// y, si el proyecto usa claves asimétricas, contra sus claves públicas sin llamar a la red.
// No comprueba si la sesión se cerró en otro sitio: el token vale hasta que caduca (1 h por defecto).
// Por eso cerrar sesión borra las cookies de este navegador y, aun así, los datos los protege RLS.
// `cache` la comprueba una sola vez por petición: el layout y la página la piden los dos.
export const obtenerSesion = cache(async (): Promise<Sesion | null> => {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data) {
    return null;
  }
  const perfil = await leerPerfil(supabase, data.claims.sub);
  return perfil ? { supabase, perfil } : null;
});

// Para páginas y acciones: sin sesión, al login; con otro rol, a su inicio.
export async function exigirSesion(rol: Rol): Promise<Sesion> {
  const sesion = await obtenerSesion();
  if (!sesion) {
    redirect("/login");
  }
  if (sesion.perfil.rol !== rol) {
    redirect(rutaInicial(sesion.perfil.rol));
  }
  return sesion;
}
