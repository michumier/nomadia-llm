"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { revisarCategoriaAccion } from "@/app/(app)/admin/acciones";
import { CATEGORIAS, NOMBRE_CATEGORIA, type Categoria } from "@/nucleo/dominio/categorias";
import { avisoDeReintento, avisoDeRevisar, consecuenciaDeCorregir, type Equipo, type ResultadoRevisar } from "@/nucleo/dominio/revision";
import type { Estado } from "@/nucleo/dominio/tablero";
import { useAvisar } from "../Avisos";

// Confirmar la categoría del modelo o cambiarla, a uno o dos clics. Cada opción de cambio dice antes
// qué pasará: corregir cambia el responsable y devuelve el ticket a «Nuevo».
export function RevisarCategoria({
  id,
  categoria,
  estado,
  equipos,
  revisar,
}: Readonly<{
  id: string;
  categoria: Categoria;
  estado: Estado;
  equipos: readonly Equipo[];
  // Con «Revisar» pendiente se ofrece confirmar; sin él, solo cambiar
  revisar: boolean;
}>) {
  const avisar = useAvisar();
  const [trabajando, empezar] = useTransition();
  const [pulsada, setPulsada] = useState<Categoria | null>(null);

  function revisarA(a: Categoria) {
    setPulsada(a);
    empezar(async () => {
      // `categoria` es lo que se veía: si otro admin la cambió antes, la base no toca nada
      // Sin red la acción falla antes de llegar al servidor: es un aviso, no una pantalla rota
      const resultado = await revisarCategoriaAccion(id, categoria, a).catch((): ResultadoRevisar => ({ tipo: "error" }));
      avisar(avisoDeRevisar(resultado, a === categoria ? "confirmar" : "corregir", a));
      // La lista pierde este ticket al revisarse: el foco pasa al título para no quedarse en el aire
      document.getElementById("revision-titulo")?.focus();
      setPulsada(null);
    });
  }

  const otras = CATEGORIAS.filter((c) => c !== categoria);
  return (
    <div className="revisar" role="group" aria-label="Revisar la categoría">
      {revisar ? (
        <button type="button" className="btn primario" disabled={trabajando} onClick={() => revisarA(categoria)}>
          {trabajando && pulsada === categoria ? "Confirmando…" : `Confirmar «${NOMBRE_CATEGORIA[categoria]}»`}
        </button>
      ) : null}
      <p className="rotulo-revisar">{revisar ? "O cámbiala a…" : "Cambiar la categoría a…"}</p>
      <div className="opciones-cambio">
        {otras.map((c) => (
          <button key={c} type="button" className="opcion-cambio" disabled={trabajando} onClick={() => revisarA(c)}>
            <b>{trabajando && pulsada === c ? "Cambiando…" : NOMBRE_CATEGORIA[c]}</b>
            <small>{consecuenciaDeCorregir(equipos, c, estado)}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

// Reintentar un «Sin clasificar»: empieza un ciclo nuevo de reintentos automáticos (24 h más).
// Llama al modelo, así que puede tardar hasta unos 100 s.
export function BotonReintentar({ id }: Readonly<{ id: string }>) {
  const avisar = useAvisar();
  const router = useRouter();
  const [trabajando, setTrabajando] = useState(false);

  async function reintentar() {
    setTrabajando(true);
    try {
      let estado = 0;
      let cuerpo: unknown = null;
      try {
        const r = await fetch("/api/clasificar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ticket: id }),
        });
        estado = r.status;
        cuerpo = await r.json().catch(() => null);
      } catch {
        estado = 0;
      }
      avisar(avisoDeReintento(estado, cuerpo));
      router.refresh();
    } finally {
      setTrabajando(false);
    }
  }

  return (
    <button type="button" className="btn primario" disabled={trabajando} onClick={() => void reintentar()}>
      {trabajando ? "Reintentando… puede tardar un minuto" : "Reintentar"}
    </button>
  );
}
