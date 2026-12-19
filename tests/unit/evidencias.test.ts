import { describe, expect, it } from "vitest";
import { trocearConEvidencias } from "@/nucleo/dominio/evidencias";

const unir = (cuerpo: string, ev: string[]) =>
  trocearConEvidencias(cuerpo, ev).map((t) => t.texto).join("");

describe("trocearConEvidencias", () => {
  it("sin evidencias devuelve el cuerpo entero sin subrayar", () => {
    expect(trocearConEvidencias("Hola mundo", [])).toEqual([{ texto: "Hola mundo", subrayado: false }]);
  });

  it("subraya una frase literal y conserva el resto", () => {
    expect(trocearConEvidencias("Hola, quiero cancelar mi reserva hoy.", ["cancelar mi reserva"])).toEqual([
      { texto: "Hola, quiero ", subrayado: false },
      { texto: "cancelar mi reserva", subrayado: true },
      { texto: " hoy.", subrayado: false },
    ]);
  });

  it("ignora lo que no aparece, lo vacío y los espacios sueltos", () => {
    expect(trocearConEvidencias("Texto", ["otra cosa", "", "   "])).toEqual([{ texto: "Texto", subrayado: false }]);
  });

  it("une evidencias que se solapan o se repiten en un solo trazo", () => {
    const t = trocearConEvidencias("abcdefghij", ["abcde", "cdefg", "abcde"]);
    expect(t).toEqual([
      { texto: "abcdefg", subrayado: true },
      { texto: "hij", subrayado: false },
    ]);
  });

  it("no pierde texto en ningún caso, también con saltos de línea y en los extremos", () => {
    const cuerpo = "Línea 1\nLínea 2\n\nFirma";
    expect(unir(cuerpo, ["Línea 1", "Firma", "Línea 2\n\nFi"])).toBe(cuerpo);
  });

  it("trata el HTML como texto cualquiera", () => {
    const t = trocearConEvidencias("<b>hola</b> <script>x</script>", ["<script>x</script>"]);
    expect(t[1]).toEqual({ texto: "<script>x</script>", subrayado: true });
  });
});
