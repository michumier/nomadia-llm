import type { NextConfig } from "next";

// Cabeceras de seguridad para todas las páginas. La política de contenido es mínima a propósito: no deja que
// otra web meta esta en un marco ni cambie a dónde van los formularios, y no toca los scripts de Next.
const CABECERAS_SEGURIDAD = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: CABECERAS_SEGURIDAD }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // El archivo de correos por defecto se lee del disco: sin esto, Vercel no lo incluye en la función
  outputFileTracingIncludes: {
    "/api/importar": ["./data/emails.json"],
    "/api/reiniciar": ["./data/emails.json"],
  },
};

export default nextConfig;
