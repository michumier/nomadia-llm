import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Las etiquetas de evaluación solo las lee el script de evaluación: nada de la app las importa
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ regex: "(^|/)eval(/|$)", message: "src/ no puede importar eval/." }] },
      ],
    },
  },
  // Arquitectura hexagonal ligera: el núcleo no conoce frameworks ni proveedores
  {
    files: ["src/nucleo/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { regex: "(^|/)eval(/|$)", message: "src/ no puede importar eval/." },
            {
              regex: "^(next|react|react-dom|ai|@supabase/.*|@ai-sdk/.*)($|/)",
              message: "src/nucleo no depende de Next, React, Supabase ni del AI SDK: eso va en un adaptador.",
            },
            {
              regex: "(^|/)(adaptadores|app|componentes)(/|$)",
              message: "src/nucleo no conoce los adaptadores ni las pantallas.",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
