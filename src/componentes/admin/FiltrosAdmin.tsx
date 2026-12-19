import Link from "next/link";
import { CATEGORIAS, NOMBRE_CORTO_CATEGORIA } from "@/nucleo/dominio/categorias";
import { hrefConFiltro, type FiltroAdmin, type Situacion } from "@/nucleo/dominio/filtros-admin";
import type { Responsable } from "@/nucleo/dominio/resumen-admin";
import { ESTADOS, NOMBRE_ESTADO } from "@/nucleo/dominio/tablero";

const SITUACIONES: readonly { readonly valor: Situacion; readonly texto: string }[] = [
  ...ESTADOS.map((e) => ({ valor: e, texto: NOMBRE_ESTADO[e] })),
  { valor: "sin_clasificar", texto: "Sin clasificar" },
  { valor: "en_cola", texto: "En cola" },
];

function Grupo({
  etiqueta,
  opciones,
}: Readonly<{ etiqueta: string; opciones: readonly { href: string; texto: string; activa: boolean }[] }>) {
  return (
    <div className="filtro">
      <p className="filtro-etiqueta">{etiqueta}</p>
      <ul className="seg" aria-label={etiqueta}>
        {opciones.map((o) => (
          <li key={o.href}>
            <Link href={o.href} aria-current={o.activa ? "true" : undefined} className={o.activa ? "on" : undefined} scroll={false}>
              {o.texto}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Cada botón es un enlace: el filtro vive en la URL, se puede compartir y funciona sin JavaScript.
export function FiltrosAdmin({
  base,
  filtro,
  responsables,
  conSituacion,
}: Readonly<{ base: string; filtro: FiltroAdmin; responsables: readonly Responsable[]; conSituacion: boolean }>) {
  return (
    <nav className="filtros" aria-label="Filtros">
      {conSituacion ? (
        <Grupo
          etiqueta="Estado"
          opciones={[
            { href: hrefConFiltro(base, filtro, { situacion: null }), texto: "Todos", activa: filtro.situacion === null },
            ...SITUACIONES.map((s) => ({
              href: hrefConFiltro(base, filtro, { situacion: s.valor }),
              texto: s.texto,
              activa: filtro.situacion === s.valor,
            })),
          ]}
        />
      ) : null}
      <Grupo
        etiqueta="Equipo"
        opciones={[
          { href: hrefConFiltro(base, filtro, { categoria: null }), texto: "Todos", activa: filtro.categoria === null },
          ...CATEGORIAS.map((c) => ({
            href: hrefConFiltro(base, filtro, { categoria: c }),
            texto: NOMBRE_CORTO_CATEGORIA[c],
            activa: filtro.categoria === c,
          })),
        ]}
      />
      <Grupo
        etiqueta="Responsable"
        opciones={[
          { href: hrefConFiltro(base, filtro, { responsable: null }), texto: "Todos", activa: filtro.responsable === null },
          ...responsables.map((r) => ({
            href: hrefConFiltro(base, filtro, { responsable: r.id }),
            texto: r.nombre.split(" ")[0] ?? r.nombre,
            activa: filtro.responsable === r.id,
          })),
        ]}
      />
    </nav>
  );
}
