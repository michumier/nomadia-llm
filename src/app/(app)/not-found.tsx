import Link from "next/link";

export default function NoEncontrada() {
  return (
    <section className="pantalla-error">
      <p className="sobretitulo">404</p>
      <h1 className="titular">Esta carta no está en el buzón</h1>
      <p className="lead">El ticket no existe o no es de tu equipo. Si crees que debería estar, pregunta a administración.</p>
      <Link className="btn primario" href="/">
        Volver al inicio
      </Link>
    </section>
  );
}
