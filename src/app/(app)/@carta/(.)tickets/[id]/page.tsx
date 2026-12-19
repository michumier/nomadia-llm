import { redirect } from "next/navigation";
import { leerCarta } from "@/adaptadores/supabase/consultas";
import { leerEquipos } from "@/adaptadores/supabase/consultas-admin";
import { obtenerSesion } from "@/adaptadores/supabase/sesion";
import { CartaTicket } from "@/componentes/CartaTicket";
import { PanelCarta } from "@/componentes/PanelCarta";

// La misma carta, abierta como panel sobre la pantalla desde la que se navegó.
export default async function CartaEnPanel({ params }: { readonly params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sesion = await obtenerSesion();
  if (!sesion) redirect("/login");

  const carta = await leerCarta(sesion.supabase, id);
  // Solo el admin recibe los equipos: con ellos la carta deja revisar y reintentar
  const equipos = sesion.perfil.rol === "admin" ? await leerEquipos(sesion.supabase) : undefined;
  return (
    <PanelCarta>
      {carta ? (
        <CartaTicket carta={carta} equipos={equipos} />
      ) : (
        <div className="no-encontrada">
          <h1 id="carta-titulo">Esta carta no está en el buzón</h1>
          <p>El ticket no existe o ya no es tuyo. Puede que administración lo haya pasado a otro equipo.</p>
        </div>
      )}
    </PanelCarta>
  );
}
