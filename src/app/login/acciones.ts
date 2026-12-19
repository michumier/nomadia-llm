"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { MENSAJES_LOGIN, mensajeDeErrorLogin } from "@/adaptadores/supabase/errores-login";
import { leerPerfil, type Perfil } from "@/adaptadores/supabase/perfil";
import { crearClienteServidor } from "@/adaptadores/supabase/sesion";
import { rutaInicial } from "@/nucleo/dominio/acceso";

export type EstadoLogin = { readonly error: string | null };

const credenciales = z.object({
  correo: z.string().trim().min(1).max(254),
  clave: z.string().min(1).max(200),
});

export async function entrar(_anterior: EstadoLogin, datos: FormData): Promise<EstadoLogin> {
  const analizado = credenciales.safeParse({
    correo: datos.get("correo"),
    clave: datos.get("clave"),
  });
  if (!analizado.success) {
    return { error: "Escribe tu correo y tu contraseña." };
  }

  const supabase = await crearClienteServidor();
  let perfil: Perfil | null;
  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: analizado.data.correo,
      password: analizado.data.clave,
    });
    if (error || !data.user) {
      return { error: mensajeDeErrorLogin(error ?? {}) };
    }
    perfil = await leerPerfil(supabase, data.user.id);
  } catch (error) {
    // Red caída u otro fallo inesperado: se cuenta, no se deja una pantalla en blanco
    console.error("Fallo al iniciar sesión:", error);
    return { error: MENSAJES_LOGIN.conexion };
  }

  if (!perfil) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: "Esta cuenta no tiene acceso a la mesa de soporte." };
  }
  redirect(rutaInicial(perfil.rol));
}

export async function salir(): Promise<void> {
  const supabase = await crearClienteServidor();
  // «local»: cierra la sesión de este navegador, no las de otros dispositivos del mismo usuario
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
