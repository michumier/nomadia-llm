import type { Metadata } from "next";
import Link from "next/link";
import { leerResponsables, listarTickets, type FilaLista } from "@/adaptadores/supabase/consultas-admin";
import { exigirSesion } from "@/adaptadores/supabase/sesion";
import { FiltrosAdmin } from "@/componentes/admin/FiltrosAdmin";
import { Puntos, Sellos } from "@/componentes/Piezas";
import { NOMBRE_CATEGORIA } from "@/nucleo/dominio/categorias";
import { fechaCorta } from "@/nucleo/dominio/fechas";
import { hayFiltro, leerFiltro } from "@/nucleo/dominio/filtros-admin";
import { NOMBRE_ESTADO } from "@/nucleo/dominio/tablero";

export const metadata: Metadata = { title: "Lista de tickets — Nomadia" };
export const dynamic = "force-dynamic";

function situacion(t: FilaLista): string {
  if (t.estado) return NOMBRE_ESTADO[t.estado];
  if (t.clasificacion === "fallido") return "Sin clasificar";
  return "En cola";
}

export default async function ListaTickets({ searchParams }: { readonly searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { supabase } = await exigirSesion("admin");
  const [responsables, parametros] = await Promise.all([leerResponsables(supabase), searchParams]);
  const filtro = leerFiltro(parametros, responsables.map((r) => r.id));
  const tickets = await listarTickets(supabase, filtro);

  return (
    <div className="pantalla">
      <header className="saludo">
        <div>
          <p className="sobretitulo">Administración</p>
          <h1 className="titular">Todos los tickets</h1>
          <p className="lead" aria-live="polite">
            {tickets.length === 1 ? "1 ticket" : `${tickets.length} tickets`}
            {hayFiltro(filtro) ? " con estos filtros." : "."}
          </p>
        </div>
        {hayFiltro(filtro) ? <Link className="btn pequeno" href="/admin/tickets">Quitar filtros</Link> : null}
      </header>
      <FiltrosAdmin base="/admin/tickets" filtro={filtro} responsables={responsables} conSituacion />

      {tickets.length === 0 ? (
        <p className="vacio-general">
          {hayFiltro(filtro) ? "Ningún ticket coincide con estos filtros." : "Todavía no hay tickets. Importa correos desde la portada."}
        </p>
      ) : (
        <div className="tabla-scroll" role="region" aria-label="Lista de tickets" tabIndex={0}>
          <table className="lista-tickets">
            <thead>
              <tr>
                <th scope="col">Asunto</th>
                <th scope="col">Equipo</th>
                <th scope="col">Responsable</th>
                <th scope="col">Estado</th>
                <th scope="col">Recibido</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((t) => (
                <tr key={t.id}>
                  <th scope="row">
                    <Link href={`/tickets/${t.id}`} scroll={false}>{t.asunto}</Link>
                    <span className="sub">
                      {t.remitente}
                      {t.idExterno ? ` · ${t.idExterno}` : ""}
                    </span>
                  </th>
                  <td>{t.categoria ? NOMBRE_CATEGORIA[t.categoria] : <span className="apagado">—</span>}</td>
                  <td>{t.responsable ?? <span className="apagado">Sin responsable</span>}</td>
                  <td>
                    <span className="estado-fila">
                      {situacion(t)}
                      {t.confianza ? <Puntos confianza={t.confianza} /> : null}
                      <Sellos estado={t.estado} urgente={t.urgente} revisar={t.revisar} />
                    </span>
                  </td>
                  <td>{fechaCorta(t.recibido)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
