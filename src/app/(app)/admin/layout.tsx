import { exigirSesion } from "@/adaptadores/supabase/sesion";
import { ProveedorCola } from "@/componentes/admin/ProveedorCola";
import { montarCola } from "@/montaje";

export const dynamic = "force-dynamic";

// El bucle de importación vive aquí: al pasar de una pantalla del admin a otra no se corta.
// Cada página y cada acción comprueban el rol por su cuenta; esto no es la seguridad.
export default async function LayoutAdmin({ children }: Readonly<{ children: React.ReactNode }>) {
  await exigirSesion("admin");
  const estado = await montarCola().cola.estado();
  return <ProveedorCola estadoInicial={estado}>{children}</ProveedorCola>;
}
