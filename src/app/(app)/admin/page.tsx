import type { Metadata } from "next";
import Link from "next/link";
import { contarPendientesAdmin, resumenAdmin } from "@/adaptadores/supabase/consultas-admin";
import { exigirSesion } from "@/adaptadores/supabase/sesion";
import { PanelCola } from "@/componentes/admin/PanelCola";
import { ReiniciarDemo } from "@/componentes/admin/ReiniciarDemo";
import { fechaLarga } from "@/nucleo/dominio/fechas";
import { ESTADOS, NOMBRE_ESTADO } from "@/nucleo/dominio/tablero";

export const metadata: Metadata = { title: "Portada — Nomadia" };
export const dynamic = "force-dynamic";

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function titular(revision: number, sinClasificar: number, enCola: number, total: number): string {
  if (total === 0) return "La mesa está vacía.";
  if (enCola > 0) return `${plural(enCola, "correo", "correos")} por clasificar.`;
  const pendientes = revision + sinClasificar;
  if (pendientes === 0) return "La mesa está al día.";
  return `${plural(pendientes, "ticket espera", "tickets esperan")} una decisión tuya.`;
}

export default async function PortadaAdmin() {
  const { supabase, perfil } = await exigirSesion("admin");
  const [resumen, pendientes] = await Promise.all([resumenAdmin(supabase), contarPendientesAdmin(supabase)]);
  const maximo = Math.max(1, ...resumen.porResponsable.map((r) => r.total));

  return (
    <div className="pantalla portada">
      <header className="cabeza-portada">
        <p className="sobretitulo">Edición del {fechaLarga(new Date())} · {perfil.nombre}</p>
        <h1 className="titular">{titular(pendientes.revision, pendientes.sinClasificar, resumen.enCola, resumen.total)}</h1>
        <p className="lead">
          {resumen.total === 0
            ? "Importa los correos de ejemplo para ponerla en marcha."
            : `${plural(resumen.total, "ticket", "tickets")} en total; ${resumen.total - resumen.enCola - resumen.sinClasificar} ya con su equipo.`}
        </p>
      </header>

      <section aria-labelledby="cifras-titulo">
        <h2 id="cifras-titulo" className="sec-titulo">Tickets por estado</h2>
        <ul className="cifras">
          {ESTADOS.map((e) => (
            <li key={e}>
              <span className="n">{resumen.porEstado[e]}</span>
              <span className="l">{NOMBRE_ESTADO[e]}</span>
            </li>
          ))}
          <li className={resumen.sinClasificar > 0 ? "alerta" : undefined}>
            <span className="n">{resumen.sinClasificar}</span>
            <span className="l"><Link href="/admin/revision">Sin clasificar</Link></span>
          </li>
          <li>
            <span className="n">{resumen.enCola}</span>
            <span className="l">En cola</span>
          </li>
        </ul>
      </section>

      <div className="portada-columnas">
        <section aria-labelledby="matriz-titulo">
          <h2 id="matriz-titulo" className="sec-titulo">Quién lleva qué</h2>
          <div className="matriz-scroll" role="region" aria-labelledby="matriz-titulo" tabIndex={0}>
            <table className="matriz">
              <caption className="solo-lectores">Tickets abiertos y cerrados por responsable y estado</caption>
              <thead>
                <tr>
                  <th scope="col">Responsable</th>
                  {ESTADOS.map((e) => (
                    <th key={e} scope="col">{NOMBRE_ESTADO[e]}</th>
                  ))}
                  <th scope="col">Total</th>
                </tr>
              </thead>
              <tbody>
                {resumen.porResponsable.map((r) => (
                  <tr key={r.responsable.id}>
                    <th scope="row">
                      <Link href={`/admin/tickets?responsable=${r.responsable.id}`}>{r.responsable.nombre}</Link>
                      <span className="barra-fila" aria-hidden="true">
                        <span style={{ width: `${(r.total / maximo) * 100}%` }} />
                      </span>
                    </th>
                    {ESTADOS.map((e) => (
                      <td key={e}>{r.porEstado[e]}</td>
                    ))}
                    <td><strong>{r.total}</strong></td>
                  </tr>
                ))}
                {resumen.porResponsable.length === 0 ? (
                  <tr><td colSpan={ESTADOS.length + 2}>No hay responsables.</td></tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="pendiente-titulo" className="pendiente-tarjeta">
          <h2 id="pendiente-titulo" className="sec-titulo">Pendiente de ti</h2>
          <p>
            <Link className="enlace-grande" href="/admin/revision">
              <strong>{pendientes.revision}</strong> en revisión
            </Link>
            <span>Confianza baja, o un correo que intenta dar órdenes al modelo.</span>
          </p>
          <p>
            <Link className="enlace-grande" href="/admin/revision#sin-clasificar">
              <strong>{pendientes.sinClasificar}</strong> sin clasificar
            </Link>
            <span>El modelo no respondió. Se reintentan solos, o con «Reintentar».</span>
          </p>
          <Link className="btn" href="/admin/nuevo">Crear un ticket a mano</Link>
        </section>
      </div>

      <PanelCola />
      <ReiniciarDemo />
    </div>
  );
}
