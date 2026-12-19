import { describe, expect, it } from "vitest";
import { comprobarQueEsLocal } from "./ayudas";
import { Client } from "pg";

describe("permisos por defecto de lo que se cree en el futuro", () => {
  it("tablas, secuencias y funciones nuevas de public y privado no se conceden a public, anon ni authenticated", async () => {
    comprobarQueEsLocal();
    const bd = new Client({ connectionString: "postgresql://postgres:postgres@127.0.0.1:56422/postgres" });
    await bd.connect();
    try {
      await bd.query("begin");
      const comprobaciones: string[] = [];
      for (const esquema of ["public", "privado"]) {
        await bd.query(`create table ${esquema}.prueba_permisos (id serial primary key)`);
        await bd.query(`create function ${esquema}.prueba_funcion() returns integer language sql as 'select 1'`);
        for (const rol of ["anon", "authenticated"]) {
          const { rows } = await bd.query(
            `select has_table_privilege($1, '${esquema}.prueba_permisos', 'select') as tabla,
                    has_table_privilege($1, '${esquema}.prueba_permisos', 'insert') as escritura,
                    has_sequence_privilege($1, '${esquema}.prueba_permisos_id_seq', 'usage') as secuencia,
                    has_function_privilege($1, '${esquema}.prueba_funcion()', 'execute') as funcion`,
            [rol],
          );
          comprobaciones.push(`${esquema}/${rol}: ${JSON.stringify(rows[0])}`);
        }
        // PUBLIC: ningún privilegio concedido a todo el mundo en la lista de permisos
        const { rows: publicos } = await bd.query(
          `select (select count(*) from aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a where a.grantee = 0) as en_tabla,
                  (select count(*) from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0) as en_funcion
           from pg_class c, pg_proc p
           where c.oid = '${esquema}.prueba_permisos'::regclass and p.oid = '${esquema}.prueba_funcion()'::regprocedure`,
        );
        comprobaciones.push(`${esquema}/PUBLIC: ${JSON.stringify(publicos[0])}`);
      }
      expect(comprobaciones).toEqual([
        'public/anon: {"tabla":false,"escritura":false,"secuencia":false,"funcion":false}',
        'public/authenticated: {"tabla":false,"escritura":false,"secuencia":false,"funcion":false}',
        'public/PUBLIC: {"en_tabla":"0","en_funcion":"0"}',
        'privado/anon: {"tabla":false,"escritura":false,"secuencia":false,"funcion":false}',
        'privado/authenticated: {"tabla":false,"escritura":false,"secuencia":false,"funcion":false}',
        'privado/PUBLIC: {"en_tabla":"0","en_funcion":"0"}',
      ]);
    } finally {
      await bd.query("rollback");
      await bd.end();
    }
  });
});
