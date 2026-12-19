"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import { avisoDeMover, type ResultadoMover } from "@/nucleo/dominio/mover";
import type { Estado } from "@/nucleo/dominio/tablero";

type Aviso = {
  readonly id: number;
  readonly tipo: "ok" | "aviso" | "error";
  readonly texto: string;
  readonly accion?: { readonly etiqueta: string; readonly alHacer: () => void };
};

type Avisar = (aviso: Omit<Aviso, "id">) => void;

const ContextoAvisos = createContext<Avisar | null>(null);

const SEGUNDOS_VISIBLE = 7;

export function ProveedorAvisos({ children }: { readonly children: React.ReactNode }) {
  const [avisos, setAvisos] = useState<readonly Aviso[]>([]);
  const siguiente = useRef(1);

  const quitar = useCallback((id: number) => {
    setAvisos((actuales) => actuales.filter((a) => a.id !== id));
  }, []);

  const avisar = useCallback<Avisar>(
    (aviso) => {
      const id = siguiente.current++;
      // Como mucho tres a la vez: si alguien mueve diez tarjetas seguidas, no se tapa la pantalla
      setAvisos((actuales) => [...actuales.slice(-2), { ...aviso, id }]);
      window.setTimeout(() => quitar(id), SEGUNDOS_VISIBLE * 1000);
    },
    [quitar],
  );

  return (
    <ContextoAvisos.Provider value={avisar}>
      {children}
      <div className="avisos" aria-live="polite" aria-atomic="false">
        {avisos.map((a) => (
          <div key={a.id} className={`aviso ${a.tipo}`} role={a.tipo === "error" ? "alert" : "status"}>
            <span>{a.texto}</span>
            {a.accion ? (
              <button
                type="button"
                onClick={() => {
                  a.accion?.alHacer();
                  quitar(a.id);
                }}
              >
                {a.accion.etiqueta}
              </button>
            ) : null}
            <button type="button" className="cerrar-aviso" aria-label="Cerrar aviso" onClick={() => quitar(a.id)}>
              ×
            </button>
          </div>
        ))}
      </div>
    </ContextoAvisos.Provider>
  );
}

export function useAvisar(): Avisar {
  const avisar = useContext(ContextoAvisos);
  if (!avisar) {
    throw new Error("useAvisar solo funciona dentro de ProveedorAvisos");
  }
  return avisar;
}

// Muestra el resultado de mover un ticket. `deshacer` solo se ofrece si se ha movido de verdad.
export function useAvisarMovimiento(): (resultado: ResultadoMover, destino: Estado, deshacer: () => void) => void {
  const avisar = useAvisar();
  return useCallback(
    (resultado, destino, deshacer) => {
      const { tipo, texto, deshacer: puedeDeshacer } = avisoDeMover(resultado, destino);
      avisar({ tipo, texto, accion: puedeDeshacer ? { etiqueta: "Deshacer", alHacer: deshacer } : undefined });
    },
    [avisar],
  );
}
