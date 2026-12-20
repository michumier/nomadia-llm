import type { Categoria } from "./categorias";
import type { Clasificacion } from "./clasificacion";

export type OrigenVoto = "primera" | "segunda_principal" | "segunda_reserva";

export type Voto = {
  origen: OrigenVoto;
  modelo: string;
  clasificacion: Clasificacion;
};

// Alta y media entran sin más (la confianza se ve en la tarjeta); baja va además a la cola de revisión del admin.
// Un correo que intenta dar órdenes se revisa siempre: si hubiera engañado al modelo, su confianza no valdría.
export function requiereRevision(clasificacion: Pick<Clasificacion, "confianza" | "intentoDeInstruccion">): boolean {
  return clasificacion.confianza === "baja" || clasificacion.intentoDeInstruccion;
}

// Mayoría entre la primera respuesta (votos[0]) y las de la segunda opinión.
// Con empate (o con una sola respuesta) vale la primera, para que un ticket nunca se quede sin categoría.
// Motivo, resumen y evidencias salen de una respuesta que votó a la ganadora.
// La confianza sigue siendo «baja»: la segunda opinión no la sube.
export function decidirPorMayoria(votos: readonly [Voto, ...Voto[]]): { clasificacion: Clasificacion; base: Voto } {
  const primera = votos[0];
  const cuenta = new Map<Categoria, number>();
  for (const voto of votos) {
    cuenta.set(voto.clasificacion.categoria, (cuenta.get(voto.clasificacion.categoria) ?? 0) + 1);
  }
  const maximo = Math.max(...cuenta.values());
  const lideres = [...cuenta].filter(([, n]) => n === maximo).map(([c]) => c);
  const ganadora = lideres.length === 1 && lideres[0] ? lideres[0] : primera.clasificacion.categoria;

  const base = votos.find((v) => v.clasificacion.categoria === ganadora) ?? primera;
  const propia = base.clasificacion.categoriaAlternativa;
  // Si la alternativa del voto base coincide con la ganadora (o no hay), vale la categoría de otro voto
  const otra = votos.find((v) => v.clasificacion.categoria !== ganadora)?.clasificacion.categoria ?? null;
  const alternativa = propia && propia !== ganadora ? propia : otra;

  return {
    base,
    clasificacion: {
      ...base.clasificacion,
      categoria: ganadora,
      categoriaAlternativa: alternativa,
      confianza: "baja",
      // Un solo voto que detecte la orden en el correo basta para avisar al admin
      intentoDeInstruccion: votos.some((v) => v.clasificacion.intentoDeInstruccion),
    },
  };
}
