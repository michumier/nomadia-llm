import { Fragment } from "react";
import { NOMBRE_CATEGORIA } from "@/nucleo/dominio/categorias";
import type { Carta } from "@/nucleo/dominio/carta";
import { trocearConEvidencias } from "@/nucleo/dominio/evidencias";
import { describirReintento, explicarFallo } from "@/nucleo/dominio/fallos";
import { fechaHora } from "@/nucleo/dominio/fechas";
import { describirEvento } from "@/nucleo/dominio/historial";
import { motivosDeRevision, type Equipo } from "@/nucleo/dominio/revision";
import { BotonReintentar, RevisarCategoria } from "./admin/AccionesRevision";
import { EsperaClasificacion } from "./EsperaClasificacion";
import { colorEquipo, Puntos, Sellos } from "./Piezas";
import { SelectorEstado } from "./SelectorEstado";

// Hasta qué palabra se escalona la animación: una nota larga no debe tardar medio minuto en escribirse
const MAX_RETRASO_PALABRAS = 45;

// Todo el texto del correo (asunto, remitente, cuerpo) llega de fuera y se pinta como texto: React lo escapa,
// no hay HTML, y los enlaces se quedan como texto sin enlace.
// `equipos` solo lo pasa quien es admin: con él la carta ofrece revisar la categoría y reintentar los fallidos.
export function CartaTicket({ carta, equipos }: { readonly carta: Carta; readonly equipos?: readonly Equipo[] }) {
  const clasificado = carta.clasificacion === "clasificado" && carta.categoria !== null;
  const trozos = trocearConEvidencias(carta.cuerpo, carta.evidencias);
  const palabras = carta.motivo ? carta.motivo.split(/\s+/).filter(Boolean) : [];

  return (
    <article className="carta" style={carta.categoria ? colorEquipo(carta.categoria) : undefined}>
      <p className="ruta">
        <span>Buzón</span>
        <span className="trazo" aria-hidden="true" />
        {clasificado && carta.categoria ? (
          <span>
            <b>{NOMBRE_CATEGORIA[carta.categoria]}</b>
            {carta.responsable ? ` · ${carta.responsable}` : ""}
          </span>
        ) : (
          <span>Sin asignar</span>
        )}
      </p>

      <h1 id="carta-titulo" className="carta-asunto">
        {carta.asunto}
      </h1>
      <p className="carta-de">
        De {carta.remitente} ({carta.email}) · <time dateTime={carta.recibido}>{fechaHora(carta.recibido)}</time>
        {carta.idExterno ? ` · ${carta.idExterno}` : ""}
      </p>
      <p className="sellos-carta">
        <Sellos estado={carta.estado} urgente={carta.urgente} revisar={carta.revisar} />
      </p>

      {carta.intentoInstruccion ? (
        <p className="aviso-instruccion" role="note">
          <strong>Este correo intenta dar órdenes al clasificador.</strong> Se ha tratado como texto del cliente, no como
          instrucciones. Administración lo revisará.
        </p>
      ) : null}

      {clasificado ? (
        <>
          <div className="nota">
            <p className="rotulo">Nota del clasificador</p>
            <p className="mano">
              {palabras.map((p, i) => (
                // El espacio va fuera: dentro de un inline-block el navegador se lo come
                <Fragment key={i}>
                  <span style={{ "--i": Math.min(i, MAX_RETRASO_PALABRAS) } as React.CSSProperties}>{p}</span>{" "}
                </Fragment>
              ))}
            </p>
            <div className="veredicto">
              {carta.categoria ? <span className="cat">{NOMBRE_CATEGORIA[carta.categoria]}</span> : null}
              {carta.confianza ? <Puntos confianza={carta.confianza} conTexto /> : null}
              {carta.urgente ? <span>Marcado como urgente</span> : null}
            </div>
            {carta.categoriaModelo && carta.categoria && carta.categoriaModelo !== carta.categoria ? (
              <p className="alt">
                El modelo propuso «{NOMBRE_CATEGORIA[carta.categoriaModelo]}»; una persona de administración la cambió.
              </p>
            ) : null}
            {carta.alternativa && carta.alternativa !== carta.categoriaModelo ? (
              <p className="alt">Segunda opción del modelo: {NOMBRE_CATEGORIA[carta.alternativa]}.</p>
            ) : null}
            {carta.revisar && !equipos ? (
              <p className="alt">
                {carta.confianza === "baja"
                  ? "Confianza baja: administración revisará la categoría."
                  : "Administración revisará este ticket."}
              </p>
            ) : null}
          </div>
          {carta.resumen ? (
            <p className="carta-resumen">
              <b>En una línea:</b> {carta.resumen}
            </p>
          ) : null}
          {equipos && carta.categoria && carta.estado ? (
            <section className="revision-carta" aria-label="Revisión de administración">
              {carta.revisar ? (
                <>
                  <h2 className="sobretitulo-carta">Por qué está en la cola de revisión</h2>
                  <ul className="motivos">
                    {motivosDeRevision({
                      confianza: carta.confianza ?? "alta",
                      intentoInstruccion: carta.intentoInstruccion,
                      alternativa: carta.alternativa,
                      categoria: carta.categoria,
                    }).map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                  <RevisarCategoria id={carta.id} categoria={carta.categoria} estado={carta.estado} equipos={equipos} revisar />
                </>
              ) : (
                <details className="corregir-carta">
                  <summary>Corregir la categoría</summary>
                  <RevisarCategoria id={carta.id} categoria={carta.categoria} estado={carta.estado} equipos={equipos} revisar={false} />
                </details>
              )}
            </section>
          ) : null}
          {carta.estado ? <SelectorEstado id={carta.id} estado={carta.estado} /> : null}
        </>
      ) : (
        <div className="aviso-instruccion sin-clasificar" role="note">
          {carta.clasificacion === "fallido" ? (
            <>
              <p>
                <strong>Este correo aún no tiene categoría.</strong> {explicarFallo(carta.ultimoError)}
              </p>
              <p>{describirReintento(carta.proximoReintento, new Date())}</p>
              {equipos ? <BotonReintentar id={carta.id} /> : null}
            </>
          ) : (
            <EsperaClasificacion />
          )}
        </div>
      )}

      <h2 className="sobretitulo-carta">El correo</h2>
      <div className="cuerpo">
        {trozos.map((t, i) => {
          if (!t.subrayado) return <span key={i}>{t.texto}</span>;
          const orden = trozos.slice(0, i).filter((x) => x.subrayado).length;
          return (
            <mark key={i} style={{ "--d": `${0.55 + orden * 0.3}s` } as React.CSSProperties}>
              {t.texto}
            </mark>
          );
        })}
      </div>

      <h2 className="sobretitulo-carta">Historial</h2>
      <ol className="historial">
        {carta.historial.map((e) => {
          const { quien, que } = describirEvento(e);
          return (
            <li key={e.id}>
              <span>
                <b>{quien}.</b> {que}
              </span>
              <time dateTime={e.fecha}>{fechaHora(e.fecha)}</time>
            </li>
          );
        })}
      </ol>
    </article>
  );
}
