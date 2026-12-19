import { contarTicketsVisibles } from "@/adaptadores/supabase/consultas";
import { exigirSesion } from "@/adaptadores/supabase/sesion";

export default async function Tablero() {
  const { supabase, perfil } = await exigirSesion("responsable");
  const visibles = await contarTicketsVisibles(supabase);
  return (
    <section>
      <p className="sobretitulo">{perfil.cargo}</p>
      <h1 className="titular">Hola, {perfil.nombre.split(" ")[0]}.</h1>
      <p className="lead">
        Puedes ver <strong>{visibles}</strong> tickets: solo los de tu equipo.
      </p>
    </section>
  );
}
