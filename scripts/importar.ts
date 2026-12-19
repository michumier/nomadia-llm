// Importa un archivo de correos y procesa la cola hasta acabar. Hace lo mismo que el botón del admin
// y usa los mismos casos de uso.
// Uso: npm run importar -- [archivo.json]     (sin archivo: data/emails.json)
// Hace llamadas reales al modelo y gasta cuota de NVIDIA.
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { importarCorreos } from "../src/nucleo/casos/importar-correos";
import { procesarLote } from "../src/nucleo/casos/procesar-lote";
import { SEGUIMIENTO_INICIAL, mensajeDeParada, siguientePaso, type Seguimiento } from "../src/nucleo/dominio/cola";
import { leerArchivoPorDefecto } from "../src/adaptadores/web/archivo-por-defecto";
import { montarClasificador } from "../src/montaje";

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const argumento = process.argv[2];
  const texto = argumento ? await readFile(resolve(argumento), "utf8") : await leerArchivoPorDefecto();
  const dependencias = montarClasificador();

  const resultado = await importarCorreos(dependencias, texto, dependencias.topes.importacion);
  if (!resultado.ok) {
    console.error(resultado.motivo);
    process.exit(1);
  }
  const r = resultado.resumen;
  console.log(`${r.leidos} leídos · ${r.nuevos} nuevos · ${r.repetidos} repetidos · ${r.distintos} distintos · ${r.erroneos} con error`);
  if (r.idsDistintos.length > 0) console.log(`Mismo id con otro contenido (no se pisa): ${r.idsDistintos.join(", ")}`);
  for (const e of r.errores) console.log(`  posición ${e.posicion}${e.id ? ` (${e.id})` : ""}: ${e.motivo}`);
  if (r.erroresOmitidos > 0) console.log(`  …y ${r.erroresOmitidos} más`);

  let seguimiento: Seguimiento = SEGUIMIENTO_INICIAL;
  for (;;) {
    const lote = await procesarLote(dependencias);
    const estado = await dependencias.cola.estado();
    console.log(
      `Lote: ${lote.clasificados} clasificados, ${lote.fallidos} fallidos · ${estado.clasificados}/${estado.total} hechos, ${estado.pendientes + estado.procesando} en cola, ${estado.fallidos} sin clasificar`,
    );
    const paso = siguientePaso(seguimiento, lote, estado);
    seguimiento = paso.seguimiento;
    if (!paso.seguir) {
      console.log(mensajeDeParada(paso.motivo, estado));
      if (estado.reintentoProgramado > 0) console.log(`${estado.reintentoProgramado} tienen un reintento automático programado.`);
      return;
    }
    if (paso.esperarMs > 0) await pausa(paso.esperarMs);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Error desconocido");
  process.exit(1);
});
