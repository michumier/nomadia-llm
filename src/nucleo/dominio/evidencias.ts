export type Trozo = { readonly texto: string; readonly subrayado: boolean };

// Parte el cuerpo del correo en trozos para subrayar las frases que citó el modelo.
// El cuerpo es un dato no fiable y el modelo puede equivocarse: lo que no aparece literal se ignora,
// y lo que se solapa con otra evidencia se une en un solo trazo, así que nunca se pierde ni se repite texto.
export function trocearConEvidencias(cuerpo: string, evidencias: readonly string[]): Trozo[] {
  const rangos: { inicio: number; fin: number }[] = [];
  for (const evidencia of evidencias) {
    const buscada = evidencia.trim();
    if (buscada === "") continue;
    const inicio = cuerpo.indexOf(buscada);
    if (inicio === -1) continue;
    rangos.push({ inicio, fin: inicio + buscada.length });
  }
  rangos.sort((a, b) => a.inicio - b.inicio || a.fin - b.fin);

  const unidos: { inicio: number; fin: number }[] = [];
  for (const rango of rangos) {
    const ultimo = unidos.at(-1);
    if (ultimo && rango.inicio <= ultimo.fin) {
      ultimo.fin = Math.max(ultimo.fin, rango.fin);
    } else {
      unidos.push({ ...rango });
    }
  }

  const trozos: Trozo[] = [];
  let cursor = 0;
  for (const { inicio, fin } of unidos) {
    if (inicio > cursor) trozos.push({ texto: cuerpo.slice(cursor, inicio), subrayado: false });
    trozos.push({ texto: cuerpo.slice(inicio, fin), subrayado: true });
    cursor = fin;
  }
  if (cursor < cuerpo.length) trozos.push({ texto: cuerpo.slice(cursor), subrayado: false });
  return trozos;
}
