"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { ProveedorAvisos } from "./Avisos";

// La carta como panel sobre el tablero. Usa <dialog>: el navegador se encarga de dejar el resto inerte,
// de que el foco no se escape y de cerrar con Escape. Al cerrar volvemos atrás en el historial (la URL
// recupera /tablero) y el foco vuelve a la tarjeta desde la que se abrió.
export function PanelCarta({ children }: { readonly children: React.ReactNode }) {
  const router = useRouter();
  // El hueco de la carta puede conservar la última carta al navegar a otra pantalla: solo se pinta en /tickets/…
  const visible = usePathname().startsWith("/tickets/");
  const dialogo = useRef<HTMLDialogElement>(null);
  const quienAbrio = useRef<HTMLElement | null>(null);
  const cerrando = useRef(false);

  useEffect(() => {
    const el = dialogo.current;
    if (!visible || !el) return;
    cerrando.current = false;
    // En desarrollo React ejecuta el efecto dos veces: solo se anota el primer foco, el de la tarjeta
    quienAbrio.current ??= document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!el.open) el.showModal();
    return () => quienAbrio.current?.focus();
  }, [visible]);

  if (!visible) return null;

  return (
    <dialog
      ref={dialogo}
      className="panel-carta"
      aria-labelledby="carta-titulo"
      onClose={() => {
        if (cerrando.current) return;
        cerrando.current = true;
        router.back();
      }}
      onClick={(e) => {
        // Un clic en la sombra de detrás (el propio <dialog>, no su contenido) cierra el panel
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <div className="panel-contenido">
        <button type="button" className="x" aria-label="Cerrar la carta" onClick={() => dialogo.current?.close()}>
          ×
        </button>
        {/* Con showModal() todo lo de fuera del diálogo queda inerte, avisos incluidos: los de la carta van dentro */}
        <ProveedorAvisos>{children}</ProveedorAvisos>
      </div>
    </dialog>
  );
}
