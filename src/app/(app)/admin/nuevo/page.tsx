import type { Metadata } from "next";
import { exigirSesion } from "@/adaptadores/supabase/sesion";
import { FormularioAlta } from "@/componentes/admin/FormularioAlta";

export const metadata: Metadata = { title: "Nuevo ticket — Nomadia" };
// La clasificación posterior al alta corre en esta misma función
export const maxDuration = 120;

export default async function NuevoTicket() {
  await exigirSesion("admin");
  return (
    <div className="pantalla estrecha">
      <header className="saludo">
        <div>
          <p className="sobretitulo">Administración</p>
          <h1 className="titular">Nuevo ticket</h1>
          <p className="lead">Apunta un correo que no ha entrado por el buzón. El modelo propone la categoría: aquí no se elige.</p>
        </div>
      </header>
      <FormularioAlta />
    </div>
  );
}
