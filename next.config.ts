import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
