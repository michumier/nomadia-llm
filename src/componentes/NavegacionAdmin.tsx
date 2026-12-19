"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Enlace = { readonly href: string; readonly texto: string; readonly aviso?: number };

function activo(ruta: string, href: string): boolean {
  return href === "/admin" ? ruta === href : ruta === href || ruta.startsWith(`${href}/`);
}

// `aviso` de Revisión suma lo que espera una decisión: tickets con «Revisar» y «Sin clasificar».
export function NavegacionAdmin({ pendientes }: { readonly pendientes: number }) {
  const ruta = usePathname();
  const enlaces: readonly Enlace[] = [
    { href: "/admin", texto: "Portada" },
    { href: "/admin/tablero", texto: "Tablero" },
    { href: "/admin/tickets", texto: "Lista" },
    { href: "/admin/revision", texto: "Revisión", aviso: pendientes },
    { href: "/admin/nuevo", texto: "Nuevo ticket" },
  ];
  return (
    <nav className="nav-admin" aria-label="Administración">
      {enlaces.map((e) => (
        <Link key={e.href} href={e.href} aria-current={activo(ruta, e.href) ? "page" : undefined}>
          {e.texto}
          {e.aviso ? (
            <span className="insignia" aria-label={`${e.aviso} pendientes`}>
              {e.aviso}
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}
