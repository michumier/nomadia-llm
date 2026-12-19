import { FormularioLogin } from "@/componentes/FormularioLogin";
import { Logo } from "@/componentes/Logo";

export default function PaginaLogin() {
  return (
    <main className="login">
      <div className="presentacion">
        <div className="marca marca-grande">
          <Logo tamano={46} />
          Nomadia
        </div>
        <h1>
          Cada correo, <em>en las manos</em> que lo pueden resolver.
        </h1>
        <p>
          Nomadia lee los correos de las agencias, decide qué equipo tiene que actuar primero y lo deja en su
          tablero.
        </p>
      </div>
      <FormularioLogin />
    </main>
  );
}
