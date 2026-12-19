"use client";

import Link from "next/link";
import { fechaCorta, fechaHora } from "@/nucleo/dominio/fechas";
import { ESTADOS, type Estado, type Tarjeta } from "@/nucleo/dominio/tablero";
import { MenuMover } from "./MenuMover";
import { colorEquipo, Iniciales, Puntos, Sellos } from "./Piezas";

export function TarjetaTicket({
  tarjeta,
  mostrarResponsable,
  alMover,
  enHueco,
  reciente,
}: {
  readonly tarjeta: Tarjeta;
  readonly mostrarResponsable: boolean;
  readonly alMover: (tarjeta: Tarjeta, a: Estado) => void;
  // Mientras se arrastra, el original deja un hueco
  readonly enHueco: boolean;
  readonly reciente: boolean;
}) {
  return (
    <article
      className={`tarjeta${enHueco ? " hueco" : ""}${reciente ? " reciente" : ""}`}
      data-id={tarjeta.id}
      style={colorEquipo(tarjeta.categoria)}
      onKeyDown={(e) => {
        // Atajo del prototipo: 1 a 4 sobre una tarjeta con el foco la llevan a esa columna
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const destino = ESTADOS[Number(e.key) - 1];
        if (destino && destino !== tarjeta.estado) {
          e.preventDefault();
          alMover(tarjeta, destino);
        }
      }}
    >
      <div className="fila">
        <time className="fecha" dateTime={tarjeta.recibido} title={fechaHora(tarjeta.recibido)}>
          {fechaCorta(tarjeta.recibido)}
        </time>
        <span className="sellos">
          <Sellos estado={tarjeta.estado} urgente={tarjeta.urgente} revisar={tarjeta.revisar} />
        </span>
      </div>
      <h4 className="asunto">
        <Link href={`/tickets/${tarjeta.id}`} scroll={false} draggable={false}>
          {tarjeta.asunto}
        </Link>
      </h4>
      {tarjeta.resumen ? <p className="resumen">{tarjeta.resumen}</p> : null}
      <div className="fila pie">
        <span className="de">{tarjeta.remitente}</span>
        <span className="pie-der">
          <Puntos confianza={tarjeta.confianza} />
          {mostrarResponsable ? <Iniciales nombre={tarjeta.responsable} /> : null}
        </span>
      </div>
      <MenuMover
        asunto={tarjeta.asunto}
        estadoActual={tarjeta.estado}
        alElegir={(estado) => alMover(tarjeta, estado)}
      />
    </article>
  );
}
