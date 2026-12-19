// Esqueleto común a las pantallas del admin: evita que la pantalla salte al cargar
export default function CargandoAdmin() {
  return (
    <div className="pantalla" aria-busy="true">
      <p className="sobretitulo">Cargando</p>
      <h1 className="titular">Preparando la mesa…</h1>
      <div className="esqueleto" />
      <div className="esqueleto" />
    </div>
  );
}
