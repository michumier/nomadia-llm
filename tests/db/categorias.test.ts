import { describe, expect, it } from "vitest";
import { CATEGORIAS, NOMBRE_CATEGORIA } from "../../src/nucleo/dominio/categorias";
import { USUARIOS_DEMO } from "../../src/nucleo/dominio/usuarios-demo";
import { entrarComo, servicio, sql } from "./ayudas";

describe("categorías y usuarios de demostración", () => {
  it("las categorías del código son las de la tabla, con su nombre y su responsable", async () => {
    const admin = await entrarComo("admin@nomadia.example");
    const { data, error } = await admin.from("categories").select("slug, name, owner:profiles(full_name)");
    expect(error).toBeNull();
    expect(data?.map((c) => c.slug).sort()).toEqual([...CATEGORIAS].sort());
    for (const c of data ?? []) {
      const esperado = USUARIOS_DEMO.find((u) => u.categoria === c.slug);
      expect(c.name).toBe(NOMBRE_CATEGORIA[c.slug as (typeof CATEGORIAS)[number]]);
      expect(c.owner?.full_name).toBe(esperado?.nombre);
    }
  });

  it("la tabla no admite una quinta categoría", async () => {
    await expect(
      sql("insert into public.categories (slug, name, owner_id) select 'otra', 'Otra', id from public.profiles limit 1"),
    ).rejects.toThrow();
  });

  it("los cinco usuarios entran con sus credenciales y tienen su perfil", async () => {
    for (const usuario of USUARIOS_DEMO) {
      const cliente = await entrarComo(usuario.email);
      const { data } = await cliente.from("profiles").select("full_name, role").eq("full_name", usuario.nombre);
      expect(data).toEqual([{ full_name: usuario.nombre, role: usuario.rol }]);
    }
  });

  it("demo:preparar se puede repetir y restaura una contraseña cambiada", async () => {
    const { prepararDemo } = await import("../../src/adaptadores/supabase/preparar-demo");
    const svc = servicio();
    const lucia = USUARIOS_DEMO.find((u) => u.email === "lucia@nomadia.example");
    const { data: lista } = await svc.auth.admin.listUsers({ perPage: 1000 });
    const id = lista.users.find((u) => u.email === lucia?.email)?.id ?? "";
    await svc.auth.admin.updateUserById(id, { password: "cambiada-por-alguien" });

    await prepararDemo(svc);
    await prepararDemo(svc);

    await expect(entrarComo("lucia@nomadia.example")).resolves.toBeDefined();
    const { count } = await svc.from("profiles").select("id", { count: "exact", head: true });
    expect(count).toBe(USUARIOS_DEMO.length);
  });

  it("si una cuenta de demostración cambió de correo, se restaura la misma cuenta sin crear otra", async () => {
    const { prepararDemo } = await import("../../src/adaptadores/supabase/preparar-demo");
    const svc = servicio();
    const { data: antes } = await svc.auth.admin.listUsers({ perPage: 1000 });
    const marc = antes.users.find((u) => u.email === "marc@nomadia.example");
    await svc.auth.admin.updateUserById(marc?.id ?? "", { email: "otro@nomadia.example", password: "cambiada-por-alguien" });

    await prepararDemo(svc);

    const { data: despues } = await svc.auth.admin.listUsers({ perPage: 1000 });
    expect(despues.users).toHaveLength(antes.users.length);
    expect(despues.users.find((u) => u.id === marc?.id)?.email).toBe("marc@nomadia.example");
    await expect(entrarComo("marc@nomadia.example")).resolves.toBeDefined();
  });
});
