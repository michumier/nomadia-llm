import type { Metadata } from "next";
import { listarTarjetas } from "@/adaptadores/supabase/consultas";
import { exigirSesion } from "@/adaptadores/supabase/sesion";
import { saludo } from "@/nucleo/dominio/fechas";
import { urgentesNuevos } from "@/nucleo/dominio/tablero";
import { Tablero } from "@/componentes/Tablero";

export const metadata: Metadata = { title: "Mi tablero — Nomadia" };

function frase(urgentes: number, nuevos: number): string {
  if (urgentes > 0) {
    const cuantos = urgentes === 1 ? "1 urgente esperando" : `${urgentes} urgentes esperando`;
    return `Tienes ${cuantos} en Nuevo. Empieza por ahí; lo demás puede esperar un café.`;
  }
  if (nuevos > 0) {
    return `Tienes ${nuevos === 1 ? "1 ticket nuevo" : `${nuevos} tickets nuevos`}. Nada arde.`;
  }
  return "No hay nada nuevo. Buen momento para cerrar lo que está en curso.";
}

export default async function PaginaTablero() {
  const { supabase, perfil } = await exigirSesion("responsable");
  // Sin filtro: RLS entrega solo los tickets de este responsable
  const tarjetas = await listarTarjetas(supabase);
  const nuevos = tarjetas.filter((t) => t.estado === "nuevo").length;

  return (
    <div className="pantalla">
      <header className="saludo">
        <div>
          <p className="sobretitulo">{perfil.cargo}</p>
          <h1 className="titular">
            {saludo(new Date())}, <em>{perfil.nombre.split(" ")[0]}</em>.
          </h1>
          <p className="lead">{frase(urgentesNuevos(tarjetas), nuevos)}</p>
        </div>
        <p className="pista">
          Arrastra las tarjetas, o usa «Mover a…» o las teclas <kbd>1</kbd>–<kbd>4</kbd> sobre una tarjeta.
        </p>
      </header>
      <Tablero tarjetas={tarjetas} etiqueta="Tu tablero" />
    </div>
  );
}
