import type { Metadata } from "next";
import Link from "next/link";
import { listarTarjetas } from "@/adaptadores/supabase/consultas";
import { contarPendientesAdmin, leerResponsables } from "@/adaptadores/supabase/consultas-admin";
import { exigirSesion } from "@/adaptadores/supabase/sesion";
import { FiltrosAdmin } from "@/componentes/admin/FiltrosAdmin";
import { Tablero } from "@/componentes/Tablero";
import { hayFiltro, leerFiltro } from "@/nucleo/dominio/filtros-admin";

export const metadata: Metadata = { title: "Tablero de la mesa — Nomadia" };
export const dynamic = "force-dynamic";

export default async function TableroAdmin({ searchParams }: { readonly searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { supabase } = await exigirSesion("admin");
  const [responsables, parametros] = await Promise.all([leerResponsables(supabase), searchParams]);
  const filtro = leerFiltro(parametros, responsables.map((r) => r.id));
  const [tarjetas, pendientes] = await Promise.all([
    listarTarjetas(supabase, {
      ...(filtro.categoria ? { categoria: filtro.categoria } : {}),
      ...(filtro.responsable ? { responsableId: filtro.responsable } : {}),
    }),
    contarPendientesAdmin(supabase),
  ]);

  return (
    <div className="pantalla">
      <header className="saludo">
        <div>
          <p className="sobretitulo">Administración</p>
          <h1 className="titular">Toda la mesa</h1>
          <p className="lead">
            {tarjetas.length === 1 ? "1 ticket" : `${tarjetas.length} tickets`} de los cuatro equipos. El círculo de cada tarjeta dice quién la
            lleva. Puedes mover estados igual que cada responsable.
          </p>
        </div>
        <p className="pista">Arrastra las tarjetas, o usa «Mover a…» o las teclas <kbd>1</kbd>–<kbd>4</kbd> sobre una tarjeta.</p>
      </header>
      <FiltrosAdmin base="/admin/tablero" filtro={filtro} responsables={responsables} conSituacion={false} />
      {pendientes.sinClasificar > 0 ? (
        <p className="aviso-panel aviso-info">
          {pendientes.sinClasificar === 1 ? "1 ticket sin clasificar, todavía sin responsable" : `${pendientes.sinClasificar} tickets sin clasificar, todavía sin responsable`}
          {" "}(no salen en el tablero). <Link href="/admin/revision#sin-clasificar">Ir a Sin clasificar</Link>
        </p>
      ) : null}
      <Tablero
        tarjetas={tarjetas}
        mostrarResponsable
        paraAdmin
        etiqueta="Tablero de todos los equipos"
        vacio={hayFiltro(filtro) ? "Ningún ticket con este filtro. Prueba con otro equipo o responsable." : "Todavía no hay tickets clasificados. Importa correos desde la portada."}
      />
    </div>
  );
}
