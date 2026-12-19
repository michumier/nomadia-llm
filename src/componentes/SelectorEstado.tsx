"use client";

import { useOptimistic, useTransition } from "react";
import { ESTADOS, NOMBRE_ESTADO, type Estado } from "@/nucleo/dominio/tablero";
import { useAvisarMovimiento } from "./Avisos";
import { moverSeguro } from "./mover-seguro";

// Los cuatro estados como botones: la forma de mover un ticket desde la carta, sin arrastrar.
export function SelectorEstado({ id, estado }: { readonly id: string; readonly estado: Estado }) {
  const [vista, moverOptimista] = useOptimistic(estado);
  const [, empezar] = useTransition();
  const avisarMovimiento = useAvisarMovimiento();

  function cambiar(de: Estado, a: Estado) {
    if (de === a) return;
    empezar(async () => {
      moverOptimista(a);
      const resultado = await moverSeguro(id, de, a);
      avisarMovimiento(resultado, a, () => cambiar(a, de));
    });
  }

  return (
    <div className="estados" role="group" aria-label="Estado del ticket">
      <span className="deslizador" style={{ transform: `translateX(${ESTADOS.indexOf(vista) * 100}%)` }} aria-hidden="true" />
      {ESTADOS.map((e) => (
        <button key={e} type="button" aria-pressed={e === vista} onClick={() => cambiar(vista, e)}>
          {NOMBRE_ESTADO[e]}
        </button>
      ))}
    </div>
  );
}
