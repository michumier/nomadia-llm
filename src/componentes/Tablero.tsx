"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import {
  agruparPorEstado,
  ESTADOS,
  moverEnLista,
  NOMBRE_ESTADO,
  TEXTO_COLUMNA_VACIA,
  TEXTO_COLUMNA_VACIA_ADMIN,
  type Estado,
  type Tarjeta,
} from "@/nucleo/dominio/tablero";
import { useAvisarMovimiento } from "./Avisos";
import { moverSeguro } from "./mover-seguro";
import { TarjetaTicket } from "./TarjetaTicket";

const UMBRAL_ARRASTRE_PX = 6;

type Arrastre = {
  readonly tarjeta: Tarjeta;
  readonly origen: HTMLElement;
  readonly x0: number;
  readonly y0: number;
  fantasma: HTMLElement | null;
  dx: number;
  dy: number;
  ultimoX: number;
  ultimoT: number;
};

function columnaBajo(x: number, y: number): Estado | null {
  const destino = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-columna]")?.dataset.columna;
  return ESTADOS.find((e) => e === destino) ?? null;
}

// Tablero de cuatro columnas. No sabe de quién son los tickets: recibe las tarjetas ya filtradas
// (RLS en el responsable; filtros por equipo o responsable en el del admin) y se encarga de moverlas.
export function Tablero({
  tarjetas,
  mostrarResponsable = false,
  etiqueta,
  vacio,
  paraAdmin = false,
}: {
  readonly tarjetas: readonly Tarjeta[];
  readonly mostrarResponsable?: boolean;
  readonly etiqueta: string;
  // Texto cuando no hay ninguna tarjeta; por defecto, el del responsable
  readonly vacio?: string;
  // Textos de las columnas vacías pensados para quien mira los cuatro equipos
  readonly paraAdmin?: boolean;
}) {
  const [vista, moverOptimista] = useOptimistic(tarjetas, (actuales, { id, a }: { id: string; a: Estado }) =>
    moverEnLista(actuales, id, a),
  );
  const [, empezar] = useTransition();
  const avisarMovimiento = useAvisarMovimiento();
  const [arrastrando, setArrastrando] = useState<string | null>(null);
  const [sobre, setSobre] = useState<Estado | null>(null);
  const [reciente, setReciente] = useState<string | null>(null);
  // Tras mover con el teclado, el foco sigue a la tarjeta a su nueva columna (al cambiar de columna se vuelve a crear)
  const enfocar = useRef<string | null>(null);

  useEffect(() => {
    const id = enfocar.current;
    if (!id) return;
    const enlace = Array.from(document.querySelectorAll<HTMLElement>("[data-columna] .tarjeta")).find((t) => t.dataset.id === id)?.querySelector<HTMLElement>("a");
    if (enlace) {
      enlace.focus({ preventScroll: false });
      enfocar.current = null;
    }
  }, [tarjetas, reciente]);

  useEffect(() => {
    if (!reciente) return;
    const t = window.setTimeout(() => setReciente(null), 1200);
    return () => window.clearTimeout(t);
  }, [reciente]);

  function mover(tarjeta: Tarjeta, a: Estado, conFoco = true) {
    if (tarjeta.estado === a) return;
    if (conFoco) enfocar.current = tarjeta.id;
    // `tarjeta.estado` es lo que se veía (ya con otros movimientos optimistas): es lo que exige mover_ticket
    empezar(async () => {
      moverOptimista({ id: tarjeta.id, a });
      setReciente(tarjeta.id);
      const resultado = await moverSeguro(tarjeta.id, tarjeta.estado, a);
      avisarMovimiento(resultado, a, () => mover({ ...tarjeta, estado: a }, tarjeta.estado));
    });
  }

  function alPulsar(e: React.PointerEvent<HTMLElement>) {
    // El arrastre es para ratón y lápiz; en táctil el dedo desplaza el tablero y se mueve con «Mover a…»
    if (e.pointerType === "touch" || e.button !== 0) return;
    const origen = (e.target as HTMLElement).closest<HTMLElement>(".tarjeta");
    if (!origen || (e.target as HTMLElement).closest(".mover")) return;
    const tarjeta = vista.find((t) => t.id === origen.dataset.id);
    if (!tarjeta) return;

    const estado: Arrastre = {
      tarjeta,
      origen,
      x0: e.clientX,
      y0: e.clientY,
      fantasma: null,
      dx: 0,
      dy: 0,
      ultimoX: e.clientX,
      ultimoT: e.timeStamp,
    };

    const limpiar = () => {
      window.removeEventListener("pointermove", alMoverPuntero);
      window.removeEventListener("pointerup", alSoltar);
      window.removeEventListener("pointercancel", alCancelar);
      window.removeEventListener("keydown", alTeclear);
      estado.fantasma?.remove();
      document.body.classList.remove("arrastrando");
      setArrastrando(null);
      setSobre(null);
    };

    function alMoverPuntero(ev: PointerEvent) {
      if (!estado.fantasma) {
        if (Math.hypot(ev.clientX - estado.x0, ev.clientY - estado.y0) < UMBRAL_ARRASTRE_PX) return;
        const caja = estado.origen.getBoundingClientRect();
        const fantasma = estado.origen.cloneNode(true) as HTMLElement;
        fantasma.classList.add("fantasma");
        fantasma.removeAttribute("data-id");
        fantasma.style.width = `${caja.width}px`;
        fantasma.style.left = `${caja.left}px`;
        fantasma.style.top = `${caja.top}px`;
        document.body.appendChild(fantasma);
        document.body.classList.add("arrastrando");
        estado.fantasma = fantasma;
        setArrastrando(estado.tarjeta.id);
      }
      estado.dx = ev.clientX - estado.x0;
      estado.dy = ev.clientY - estado.y0;
      // La inclinación sigue a la velocidad horizontal: la tarjeta «pesa»
      const dt = Math.max(ev.timeStamp - estado.ultimoT, 1);
      const inclinacion = Math.max(-7, Math.min(7, ((ev.clientX - estado.ultimoX) / dt) * 3));
      estado.ultimoX = ev.clientX;
      estado.ultimoT = ev.timeStamp;
      estado.fantasma.style.transform = `translate(${estado.dx}px, ${estado.dy}px) rotate(${inclinacion}deg)`;
      setSobre(columnaBajo(ev.clientX, ev.clientY));
    }

    function alSoltar(ev: PointerEvent) {
      const arrastro = estado.fantasma !== null;
      const destino = arrastro ? columnaBajo(ev.clientX, ev.clientY) : null;
      limpiar();
      if (arrastro) {
        // El clic que sigue a soltar no debe abrir la carta
        const tragar = (c: MouseEvent) => c.stopPropagation();
        window.addEventListener("click", tragar, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener("click", tragar, { capture: true }), 100);
        if (destino) mover(estado.tarjeta, destino, false);
      }
    }

    function alCancelar() {
      limpiar();
    }

    function alTeclear(ev: KeyboardEvent) {
      if (ev.key === "Escape") limpiar();
    }

    window.addEventListener("pointermove", alMoverPuntero);
    window.addEventListener("pointerup", alSoltar);
    window.addEventListener("pointercancel", alCancelar);
    window.addEventListener("keydown", alTeclear);
  }

  const grupos = agruparPorEstado(vista);
  const total = vista.length;

  return (
    <>
      {total === 0 ? (
        <p className="vacio-general">
          {vacio ?? "Todavía no hay tickets aquí. Cuando el clasificador reparta correos de tu categoría, aparecerán en «Nuevo»."}
        </p>
      ) : null}
      <section className="tablero" aria-label={etiqueta} onPointerDown={alPulsar}>
        {ESTADOS.map((estado) => (
          <div
            key={estado}
            className={`columna${sobre === estado ? " sobre" : ""}`}
            data-columna={estado}
            role="group"
            aria-labelledby={`col-${estado}`}
          >
            <h3 id={`col-${estado}`}>
              {NOMBRE_ESTADO[estado]}
              <span className="contador" aria-label={`${grupos[estado].length} tickets`}>
                {grupos[estado].length}
              </span>
            </h3>
            <div className="lista">
              {grupos[estado].map((t) => (
                <TarjetaTicket
                  key={t.id}
                  tarjeta={t}
                  mostrarResponsable={mostrarResponsable}
                  alMover={mover}
                  enHueco={arrastrando === t.id}
                  reciente={reciente === t.id}
                />
              ))}
              {grupos[estado].length === 0 ? <p className="vacia">{(paraAdmin ? TEXTO_COLUMNA_VACIA_ADMIN : TEXTO_COLUMNA_VACIA)[estado]}</p> : null}
            </div>
          </div>
        ))}
      </section>
    </>
  );
}
