import type { CSSProperties } from "react";
import type { Categoria } from "@/nucleo/dominio/categorias";
import type { Confianza, Estado } from "@/nucleo/dominio/tablero";

// El color del equipo llega a los estilos como --c; el CSS lo usa para la franja, el subrayado y la nota.
export function colorEquipo(categoria: Categoria): CSSProperties {
  const color: Record<Categoria, string> = {
    reservas: "var(--res)",
    facturacion: "var(--fac)",
    incidencias: "var(--inc)",
    tecnico: "var(--tec)",
  };
  return { "--c": color[categoria] } as CSSProperties;
}

export function Sellos({
  estado,
  urgente,
  revisar,
}: {
  readonly estado: Estado | null;
  readonly urgente: boolean;
  readonly revisar: boolean;
}) {
  if (estado === "resuelto") {
    return <span className="sello ok">RESUELTO</span>;
  }
  return (
    <>
      {urgente ? <span className="sello urg">URGENTE</span> : null}
      {revisar ? <span className="sello rev">REVISAR</span> : null}
    </>
  );
}

const TEXTO_CONFIANZA: Readonly<Record<Confianza, string>> = {
  alta: "Confianza alta",
  media: "Confianza media",
  baja: "Confianza baja",
};

// Tres puntos y no un número: la confianza del modelo es discreta (alta, media o baja)
export function Puntos({ confianza, conTexto = false }: { readonly confianza: Confianza; readonly conTexto?: boolean }) {
  return (
    <span className="confianza" title={TEXTO_CONFIANZA[confianza]}>
      <span className={`puntos ${confianza}`} role="img" aria-label={TEXTO_CONFIANZA[confianza]}>
        <i />
        <i />
        <i />
      </span>
      {conTexto ? <span>{TEXTO_CONFIANZA[confianza]}</span> : null}
    </span>
  );
}

export function Iniciales({ nombre }: { readonly nombre: string }) {
  const iniciales = nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join("");
  return (
    <span className="avatar mini" title={nombre} aria-hidden="true">
      {iniciales}
    </span>
  );
}
