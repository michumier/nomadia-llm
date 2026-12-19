"use client";

import { useId, useRef, useState } from "react";
import { ESTADOS, NOMBRE_ESTADO, type Estado } from "@/nucleo/dominio/tablero";

// Alternativa al arrastre para teclado, lector de pantalla y móvil. Es un botón que despliega una lista
// de botones (no un menú ARIA: no promete flechas), con Escape para cerrar y el foco de vuelta al botón.
export function MenuMover({
  asunto,
  estadoActual,
  alElegir,
}: {
  readonly asunto: string;
  readonly estadoActual: Estado;
  readonly alElegir: (estado: Estado) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const idLista = useId();

  return (
    <div
      className="mover"
      ref={raiz}
      onBlur={(e) => {
        if (!raiz.current?.contains(e.relatedTarget as Node | null)) setAbierto(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && abierto) {
          e.stopPropagation();
          setAbierto(false);
          boton.current?.focus();
        }
      }}
    >
      <button
        ref={boton}
        type="button"
        className="btn-mover"
        aria-expanded={abierto}
        aria-controls={idLista}
        aria-label={`Mover «${asunto}» a otra columna`}
        onClick={() => setAbierto((v) => !v)}
      >
        Mover a…
      </button>
      {abierto ? (
        <ul id={idLista} className="mover-lista">
          {ESTADOS.filter((e) => e !== estadoActual).map((estado) => (
            <li key={estado}>
              <button
                type="button"
                onClick={() => {
                  setAbierto(false);
                  boton.current?.focus();
                  alElegir(estado);
                }}
              >
                {NOMBRE_ESTADO[estado]}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
