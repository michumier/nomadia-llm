import { redirect } from "next/navigation";
import { obtenerSesion } from "@/adaptadores/supabase/sesion";
import { Cabecera } from "@/componentes/Cabecera";

export default async function LayoutApp({ children }: Readonly<{ children: React.ReactNode }>) {
  const sesion = await obtenerSesion();
  if (!sesion) {
    redirect("/login");
  }
  return (
    <>
      <Cabecera perfil={sesion.perfil} />
      <main className="contenido">{children}</main>
    </>
  );
}
