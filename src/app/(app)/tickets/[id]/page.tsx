import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { leerCarta } from "@/adaptadores/supabase/consultas";
import { leerEquipos } from "@/adaptadores/supabase/consultas-admin";
import { obtenerSesion } from "@/adaptadores/supabase/sesion";
import { rutaInicial } from "@/nucleo/dominio/acceso";
import { CartaTicket } from "@/componentes/CartaTicket";

export const metadata: Metadata = { title: "Carta — Nomadia" };

// La carta a página completa: es lo que se ve al recargar o al abrir un enlace directo.
// Cuando se llega desde el tablero, la intercepta el panel de @carta.
export default async function PaginaCarta({ params }: { readonly params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sesion = await obtenerSesion();
  if (!sesion) redirect("/login");

  // Ajeno e inexistente dan lo mismo: RLS devuelve null en los dos casos
  const carta = await leerCarta(sesion.supabase, id);
  // Solo el admin recibe los equipos: con ellos la carta deja revisar y reintentar
  const equipos = sesion.perfil.rol === "admin" ? await leerEquipos(sesion.supabase) : undefined;
  if (!carta) notFound();

  const inicio = rutaInicial(sesion.perfil.rol);
  return (
    <section className="pagina-carta">
      <Link className="volver" href={inicio === "/tablero" ? "/tablero" : "/admin"}>
        ← Volver {inicio === "/tablero" ? "a mi tablero" : "a administración"}
      </Link>
      <CartaTicket carta={carta} equipos={equipos} />
    </section>
  );
}
