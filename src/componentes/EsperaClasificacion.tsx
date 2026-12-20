"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const CADA_MS = 2_000;
const MAXIMO_MS = 60_000;

// Vuelve a pedir la carta hasta que llegue la clasificación. Al clasificarse, este componente deja de pintarse
// y el reloj se para; si tarda más de un minuto, se deja de insistir.
export function EsperaClasificacion() {
  const router = useRouter();
  useEffect(() => {
    const reloj = setInterval(() => router.refresh(), CADA_MS);
    const tope = setTimeout(() => clearInterval(reloj), MAXIMO_MS);
    return () => {
      clearInterval(reloj);
      clearTimeout(tope);
    };
  }, [router]);
  return <p role="status">El modelo está leyendo este correo. La clasificación aparecerá aquí.</p>;
}
