"use client";

import { useEffect, useRef, useState } from "react";
import { useCola } from "./ProveedorCola";

// Zona discreta al pie de la portada. Borra y reimporta los correos de ejemplo, así que pide confirmación
// y dice qué se borra. El servidor comprueba que el modelo responde antes de tocar nada.
export function ReiniciarDemo() {
  const { importar, subiendo } = useCola();
  const dialogo = useRef<HTMLDialogElement>(null);
  const [manuales, setManuales] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState(false);

  useEffect(() => {
    const el = dialogo.current;
    const alCerrar = () => {
      setManuales(false);
      setError(null);
    };
    el?.addEventListener("close", alCerrar);
    return () => el?.removeEventListener("close", alCerrar);
  }, []);

  async function confirmar() {
    setTrabajando(true);
    setError(null);
    const r = await importar(() =>
      fetch("/api/reiniciar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ borrarManuales: manuales }),
      }),
    );
    setTrabajando(false);
    if (r.ok) dialogo.current?.close();
    else setError(r.mensaje);
  }

  return (
    <section className="zona-reinicio" aria-labelledby="reinicio-titulo">
      <h2 id="reinicio-titulo" className="sec-titulo pequeno">Zona de demostración</h2>
      <p>Para volver a empezar la demo con los correos de ejemplo.</p>
      <button type="button" className="btn pequeno peligro" disabled={subiendo} onClick={() => dialogo.current?.showModal()}>
        Reiniciar demo…
      </button>

      <dialog ref={dialogo} className="dialogo-reinicio" aria-labelledby="reinicio-dialogo-titulo">
        <h2 id="reinicio-dialogo-titulo">¿Reiniciar la demo?</h2>
        <p>
          Se <strong>borran los correos importados</strong>, con su clasificación, su estado y su historial, y se vuelven a importar los
          de ejemplo para que el modelo los clasifique otra vez. Esto no se puede deshacer.
        </p>
        <p>Antes de borrar nada se comprueba que el modelo responde. Si no responde, no se toca nada.</p>
        <label className="casilla">
          <input type="checkbox" checked={manuales} onChange={(e) => setManuales(e.target.checked)} />
          <span>
            Borrar también las altas manuales
            <small>Sin marcar, los tickets creados a mano se conservan.</small>
          </span>
        </label>
        {error ? <p className="aviso-panel error" role="alert">{error}</p> : null}
        <div className="dialogo-acciones">
          <button type="button" className="btn" disabled={trabajando} onClick={() => dialogo.current?.close()}>
            Cancelar
          </button>
          <button type="button" className="btn primario peligro" disabled={trabajando} onClick={() => void confirmar()}>
            {trabajando ? "Comprobando el modelo…" : "Borrar y reimportar"}
          </button>
        </div>
      </dialog>
    </section>
  );
}
