"use client";

import { useEffect } from "react";

export default function ErrorDePantalla({ error, reset }: { readonly error: Error; readonly reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <section className="pantalla-error" role="alert">
      <h1 className="titular">Algo ha fallado al cargar esta pantalla</h1>
      <p className="lead">No se ha perdido nada: tus tickets siguen donde estaban. Prueba otra vez.</p>
      <button type="button" className="btn primario" onClick={reset}>
        Reintentar
      </button>
    </section>
  );
}
