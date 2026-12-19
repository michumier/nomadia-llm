import type { Categoria } from "./categorias";
import type { Rol } from "./acceso";

// Usuarios de demostración. Las contraseñas son públicas (van en el README) y solo valen aquí:
// no las uses en ningún otro sitio. Las leen `npm run demo:preparar` y los botones «entrar como…».
export type UsuarioDemo = {
  readonly email: string;
  readonly password: string;
  readonly nombre: string;
  readonly rol: Rol;
  readonly cargo: string;
  // Categoría de la que es responsable; el admin no lleva ninguna
  readonly categoria: Categoria | null;
};

export const USUARIOS_DEMO: readonly UsuarioDemo[] = [
  {
    email: "admin@nomadia.example",
    password: "demo-admin-nomadia",
    nombre: "Administración",
    rol: "admin",
    cargo: "Administración de la mesa",
    categoria: null,
  },
  {
    email: "lucia@nomadia.example",
    password: "demo-lucia-nomadia",
    nombre: "Lucía Ferrer",
    rol: "responsable",
    cargo: "Responsable de Reservas",
    categoria: "reservas",
  },
  {
    email: "marc@nomadia.example",
    password: "demo-marc-nomadia",
    nombre: "Marc Oliver",
    rol: "responsable",
    cargo: "Responsable de Facturación",
    categoria: "facturacion",
  },
  {
    email: "irene@nomadia.example",
    password: "demo-irene-nomadia",
    nombre: "Irene Salas",
    rol: "responsable",
    cargo: "Responsable de Incidencias",
    categoria: "incidencias",
  },
  {
    email: "dani@nomadia.example",
    password: "demo-dani-nomadia",
    nombre: "Dani Pons",
    rol: "responsable",
    cargo: "Responsable de Soporte técnico",
    categoria: "tecnico",
  },
];
