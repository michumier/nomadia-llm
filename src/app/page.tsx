import { redirect } from "next/navigation";
import { rutaInicial } from "@/nucleo/dominio/acceso";
import { obtenerSesion } from "@/adaptadores/supabase/sesion";

// proxy.ts ya redirige la raíz; esto cubre el caso de que se salte el proxy
export default async function Inicio() {
  const sesion = await obtenerSesion();
  redirect(sesion ? rutaInicial(sesion.perfil.rol) : "/login");
}
