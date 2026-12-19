import { redirect } from "next/navigation";
import { contarPendientesAdmin } from "@/adaptadores/supabase/consultas-admin";
import { obtenerSesion } from "@/adaptadores/supabase/sesion";
import { ProveedorAvisos } from "@/componentes/Avisos";
import { Cabecera } from "@/componentes/Cabecera";

export default async function LayoutApp({
  children,
  carta,
}: Readonly<{ children: React.ReactNode; carta: React.ReactNode }>) {
  const sesion = await obtenerSesion();
  if (!sesion) {
    redirect("/login");
  }
  // Solo el admin tiene qué revisar; el responsable no paga esta consulta
  let pendientesAdmin = 0;
  if (sesion.perfil.rol === "admin") {
    const { revision, sinClasificar } = await contarPendientesAdmin(sesion.supabase);
    pendientesAdmin = revision + sinClasificar;
  }
  return (
    <ProveedorAvisos>
      <Cabecera perfil={sesion.perfil} pendientesAdmin={pendientesAdmin} />
      <main className="contenido">{children}</main>
      {carta}
    </ProveedorAvisos>
  );
}
