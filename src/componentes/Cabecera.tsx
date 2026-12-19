import { salir } from "@/app/login/acciones";
import type { Perfil } from "@/adaptadores/supabase/perfil";
import { Logo } from "./Logo";

export function Cabecera({ perfil }: { readonly perfil: Perfil }) {
  return (
    <header className="cabecera">
      <div className="marca">
        <Logo tamano={32} />
        Nomadia
      </div>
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
