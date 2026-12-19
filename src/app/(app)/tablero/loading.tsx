import { ESTADOS, NOMBRE_ESTADO } from "@/nucleo/dominio/tablero";

// Esqueleto con la misma forma que el tablero para que no salte la pantalla al cargar
export default function CargandoTablero() {
  return (
    <div className="pantalla" aria-busy="true">
      <header className="saludo">
        <div>
          <p className="sobretitulo">Cargando</p>
          <h1 className="titular">Preparando tu tablero…</h1>
        </div>
      </header>
      <section className="tablero" aria-label="Cargando el tablero">
        {ESTADOS.map((estado) => (
          <div key={estado} className="columna">
            <h3>{NOMBRE_ESTADO[estado]}</h3>
            <div className="lista">
              <div className="esqueleto" />
              <div className="esqueleto" />
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
