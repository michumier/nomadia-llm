import type { Metadata } from "next";
import Link from "next/link";
import { leerEquipos, listarFallidos, listarRevision } from "@/adaptadores/supabase/consultas-admin";
import { exigirSesion } from "@/adaptadores/supabase/sesion";
import { BotonReintentar, RevisarCategoria } from "@/componentes/admin/AccionesRevision";
import { colorEquipo, Puntos, Sellos } from "@/componentes/Piezas";
import { NOMBRE_CATEGORIA } from "@/nucleo/dominio/categorias";
import { describirReintento, explicarFallo } from "@/nucleo/dominio/fallos";
import { fechaHora } from "@/nucleo/dominio/fechas";
import { motivosDeRevision } from "@/nucleo/dominio/revision";

export const metadata: Metadata = { title: "Revisión — Nomadia" };
export const dynamic = "force-dynamic";

export default async function Revision() {
  const { supabase } = await exigirSesion("admin");
  const [items, fallidos, equipos] = await Promise.all([listarRevision(supabase), listarFallidos(supabase), leerEquipos(supabase)]);
  const ahora = new Date();

  return (
    <div className="pantalla revision">
      <header className="saludo">
        <div>
          <p className="sobretitulo">Administración</p>
          <h1 id="revision-titulo" className="titular" tabIndex={-1}>Revisión</h1>
          <p className="lead">
            El modelo siempre propone una categoría. Aquí están los casos en los que conviene que una persona la confirme o la cambie.
          </p>
        </div>
      </header>

      <section aria-labelledby="para-revisar-titulo">
        <h2 id="para-revisar-titulo" className="sec-titulo">Para revisar <span className="contador">{items.length}</span></h2>
        {items.length === 0 ? (
          <p className="vacio-general">Nada por revisar ahora mismo.</p>
        ) : (
          <ul className="lista-revision">
            {items.map((t) => (
              <li key={t.id}>
                <article className="tarjeta-revision" style={colorEquipo(t.categoria)} aria-labelledby={`rev-${t.id}`}>
                  <div className="rev-cabeza">
                    <h3 id={`rev-${t.id}`}>
                      <Link href={`/tickets/${t.id}`} scroll={false}>{t.asunto}</Link>
                    </h3>
                    <span className="sellos"><Sellos estado={t.estado} urgente={t.urgente} revisar /></span>
                  </div>
                  <p className="rev-de">
                    {t.remitente} · <time dateTime={t.recibido}>{fechaHora(t.recibido)}</time>
                    {t.idExterno ? ` · ${t.idExterno}` : ""}
                  </p>

                  <div className="rev-propuesta">
                    <p>
                      <span className="rotulo">El modelo propone</span>
                      <b className="cat-propuesta">{NOMBRE_CATEGORIA[t.categoria]}</b>
                      <span className="rev-resp">· {t.responsable ?? "Sin responsable"}</span>
                      <Puntos confianza={t.confianza} conTexto />
                    </p>
                    {t.alternativa ? (
                      <p><span className="rotulo">Segunda opción</span> {NOMBRE_CATEGORIA[t.alternativa]}</p>
                    ) : null}
                  </div>

                  <div className="rev-porque">
                    <p className="rotulo">Por qué está en la cola</p>
                    <ul>
                      {motivosDeRevision(t).map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                  </div>

                  {t.motivo ? <p className="rev-motivo"><span className="rotulo">Motivo del modelo</span> {t.motivo}</p> : null}
                  {t.evidencias.length > 0 ? (
                    <div className="rev-evidencias">
                      <p className="rotulo">Frases del correo en las que se apoya</p>
                      <ul>
                        {t.evidencias.map((e, i) => (
                          <li key={i}><q>{e}</q></li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <RevisarCategoria id={t.id} categoria={t.categoria} estado={t.estado} equipos={equipos} revisar />
                </article>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="sin-clasificar" aria-labelledby="sin-clasificar-titulo" className="seccion-fallidos">
        <h2 id="sin-clasificar-titulo" className="sec-titulo">Sin clasificar <span className="contador">{fallidos.length}</span></h2>
        <p className="panel-ayuda">
          Tickets que el modelo no pudo clasificar. No tienen responsable hasta que lo hagan. Los pendientes y los que se están procesando
          salen en el progreso de la <Link href="/admin">portada</Link>.
        </p>
        {fallidos.length === 0 ? (
          <p className="vacio-general">Ningún ticket sin clasificar.</p>
        ) : (
          <ul className="lista-revision">
            {fallidos.map((f) => (
              <li key={f.id}>
                <article className="tarjeta-revision fallido" aria-labelledby={`fal-${f.id}`}>
                  <div className="rev-cabeza">
                    <h3 id={`fal-${f.id}`}>
                      <Link href={`/tickets/${f.id}`} scroll={false}>{f.asunto}</Link>
                    </h3>
                  </div>
                  <p className="rev-de">
                    {f.remitente} · <time dateTime={f.recibido}>{fechaHora(f.recibido)}</time>
                    {f.idExterno ? ` · ${f.idExterno}` : ""}
                  </p>
                  <p className="rev-motivo">{explicarFallo(f.ultimoError)}</p>
                  <p className="rev-motivo">{describirReintento(f.proximoReintento, ahora)}</p>
                  <div className="revisar">
                    <BotonReintentar id={f.id} />
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
