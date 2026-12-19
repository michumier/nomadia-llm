import type { SupabaseClient } from "@supabase/supabase-js";
import { CATEGORIAS, NOMBRE_CATEGORIA } from "@/nucleo/dominio/categorias";
import { USUARIOS_DEMO } from "@/nucleo/dominio/usuarios-demo";
import type { Database } from "./database.types";

// Crea (o restaura) los 5 usuarios y las 4 categorías con su responsable. Se puede repetir:
// si alguien cambió la contraseña o el correo de una cuenta de demostración, esto la deja como en el README.
// Necesita el cliente con la clave secreta.
export async function prepararDemo(admin: SupabaseClient<Database>): Promise<void> {
  const { data: lista, error: errorLista } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (errorLista) {
    throw new Error(`No se pudo listar los usuarios: ${errorLista.message}`);
  }
  const porCorreo = new Map(lista.users.map((u) => [u.email, u.id]));

  // Si alguien cambió el correo de una cuenta de demostración, se localiza por su perfil (mismo id que
  // en Auth) y se restaura el correo, en vez de crear una cuenta nueva y dejar la vieja huérfana.
  const { data: perfilesExistentes, error: errorPerfiles } = await admin.from("profiles").select("id, full_name");
  if (errorPerfiles) {
    throw new Error(`No se pudieron leer los perfiles: ${errorPerfiles.message}`);
  }
  const porNombre = new Map(perfilesExistentes.map((p) => [p.full_name, p.id]));
  const idsAuth = new Set(lista.users.map((u) => u.id));

  const ids = new Map<string, string>();
  for (const usuario of USUARIOS_DEMO) {
    const perfilId = porNombre.get(usuario.nombre);
    const existente = porCorreo.get(usuario.email) ?? (perfilId && idsAuth.has(perfilId) ? perfilId : undefined);
    if (existente) {
      const { error } = await admin.auth.admin.updateUserById(existente, {
        email: usuario.email,
        password: usuario.password,
        email_confirm: true,
      });
      if (error) throw new Error(`No se pudo restaurar ${usuario.email}: ${error.message}`);
      ids.set(usuario.email, existente);
    } else {
      const { data, error } = await admin.auth.admin.createUser({
        email: usuario.email,
        password: usuario.password,
        email_confirm: true,
      });
      if (error || !data.user) {
        throw new Error(`No se pudo crear ${usuario.email}: ${error?.message ?? "sin respuesta"}`);
      }
      ids.set(usuario.email, data.user.id);
    }
  }

  const perfiles = USUARIOS_DEMO.map((u) => ({
    id: ids.get(u.email),
    full_name: u.nombre,
    role: u.rol,
    job_title: u.cargo,
  }));

  const categorias = CATEGORIAS.map((slug) => {
    const responsable = USUARIOS_DEMO.find((u) => u.categoria === slug);
    if (!responsable) throw new Error(`La categoría ${slug} no tiene responsable en usuarios-demo.ts`);
    return { slug, name: NOMBRE_CATEGORIA[slug], owner_id: ids.get(responsable.email) };
  });

  const { error } = await admin.rpc("preparar_demo", { p_perfiles: perfiles, p_categorias: categorias });
  if (error) {
    throw new Error(`No se pudieron guardar perfiles y categorías: ${error.message}`);
  }
}
