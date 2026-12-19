import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { crearColaSupabase } from "@/adaptadores/supabase/cola";
import type { Database } from "@/adaptadores/supabase/database.types";
import { entrante } from "./ayudas";

type Llamada = { nombre: string; args: Record<string, unknown> };

// Un cliente que solo apunta las llamadas rpc y devuelve lo que se le diga
function clienteFalso(respuestas: Record<string, { data: unknown; error?: { message: string } }>) {
  const llamadas: Llamada[] = [];
  const cliente = {
    async rpc(nombre: string, args: Record<string, unknown>) {
      llamadas.push({ nombre, args });
      return { data: respuestas[nombre]?.data ?? null, error: respuestas[nombre]?.error ?? null };
    },
  } as unknown as SupabaseClient<Database>;
  return { cliente, llamadas };
}

describe("adaptador de la cola", () => {
  it("a la base solo van los campos del correo, nunca una categoría", async () => {
    const { cliente, llamadas } = clienteFalso({ importar_correos: { data: [{ id_externo: "T-001", resultado: "nuevo" }] } });
    const sucio = { ...entrante(1), categoria: "facturacion" } as ReturnType<typeof entrante>;
    await crearColaSupabase(cliente).importar([sucio]);
    expect(Object.keys((llamadas[0]?.args.p_lista as object[])[0] ?? {}).sort()).toEqual([
      "body", "from_email", "from_name", "id", "received_at", "subject",
    ]);
    expect(JSON.stringify(llamadas)).not.toContain("facturacion");
  });

  it("traduce los fallos de la base a errores sin datos del correo", async () => {
    const { cliente } = clienteFalso({ reclamar_tickets: { data: null, error: { message: "boom" } } });
    await expect(crearColaSupabase(cliente).reclamar(5)).rejects.toThrow("No se pudo reservar tickets: boom");
  });

  it("el tope de altas por minuto se traduce a un resultado, no a un error", async () => {
    const { cliente } = clienteFalso({ crear_ticket_manual: { data: null, error: { message: "demasiadas_altas" } } });
    const r = await crearColaSupabase(cliente).crearManual({ nombre: "A", email: "a@b.example", asunto: "S", cuerpo: "C" }, "admin", 5);
    expect(r).toEqual({ ok: false, motivo: "demasiadas_altas" });
  });

  it("lee el estado de la cola", async () => {
    const fila = { total: 3, clasificados: 1, pendientes: 1, procesando: 0, fallidos: 1, reintento_programado: 1, disponibles: 1 };
    const { cliente } = clienteFalso({ estado_cola: { data: [fila] } });
    expect(await crearColaSupabase(cliente).estado()).toEqual({
      total: 3, clasificados: 1, pendientes: 1, procesando: 0, fallidos: 1, reintentoProgramado: 1, disponibles: 1,
    });
  });
});
