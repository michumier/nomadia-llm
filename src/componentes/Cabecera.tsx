import Link from "next/link";
import { salir } from "@/app/login/acciones";
import type { Perfil } from "@/adaptadores/supabase/perfil";
import { rutaInicial } from "@/nucleo/dominio/acceso";
import { Logo } from "./Logo";
import { NavegacionAdmin } from "./NavegacionAdmin";

export function Cabecera({ perfil, pendientesAdmin = 0 }: { readonly perfil: Perfil; readonly pendientesAdmin?: number }) {
  return (
    <header className="cabecera">
      <Link className="marca" href={rutaInicial(perfil.rol)} aria-label="Nomadia, ir al inicio">
        <Logo tamano={32} />
        Nomadia
      </Link>
      {perfil.rol === "admin" ? <NavegacionAdmin pendientes={pendientesAdmin} /> : null}
      <div className="quien">
        <span>
          <strong>{perfil.nombre}</strong>
          {perfil.cargo ? <small>{perfil.cargo}</small> : null}
        </span>
        <form action={salir}>
          <button className="btn pequeno" type="submit">
            Cerrar sesión
          </button>
        </form>
      </div>
    </header>
  );
}
