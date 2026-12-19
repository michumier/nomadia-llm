import { contarTicketsVisibles } from "@/adaptadores/supabase/consultas";
import { exigirSesion } from "@/adaptadores/supabase/sesion";

export default async function PortadaAdmin() {
  const { supabase, perfil } = await exigirSesion("admin");
  const visibles = await contarTicketsVisibles(supabase);
  return (
    <section>
      <p className="sobretitulo">Administración</p>
      <h1 className="titular">Hola, {perfil.nombre}.</h1>
      <p className="lead">
        Entras como administrador. Puedes ver <strong>{visibles}</strong> tickets de todos los equipos.
      </p>
    </section>
  );
}
