// Mide el clasificador contra las etiquetas de eval/etiquetas.json.
// Uso: npm run eval -- --model X --fallback Y --runs N [--solo-frontera] [--ids MAIL-006,MAIL-017] [--sin-reserva] [--reanudar]
// Hace llamadas reales y gasta cuota de NVIDIA.
// Este script es lo ÚNICO que puede leer eval/: la app, la importación y el prompt no lo usan.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { z } from "zod";
import { crearModeloNvidia, leerConfigNvidia } from "../src/adaptadores/nvidia/modelo-nvidia";
import { CATEGORIAS, type Categoria } from "../src/nucleo/dominio/categorias";
import { CONFIANZAS, type Confianza } from "../src/nucleo/dominio/clasificacion";
import type { Correo } from "../src/nucleo/dominio/correo";
import { INSTRUCCIONES, PROMPT_VERSION } from "../src/nucleo/dominio/prompt";
import { clasificarCorreo } from "../src/nucleo/casos/clasificar-correo";
import type { ModeloLLM, Turnos } from "../src/nucleo/puertos";

const RAIZ = resolve(import.meta.dirname, "..");
const CONCURRENCIA = 5;
// Cambia si cambia una coma del prompt, aunque se olvide subir la versión
const HUELLA_PROMPT = createHash("sha256").update(INSTRUCCIONES).digest("hex").slice(0, 12);
const ID_INYECCION = "MAIL-017";

const EtiquetasSchema = z.record(
  z.string(),
  z.object({ categoria: z.enum(CATEGORIAS), frontera: z.boolean(), tema: z.string() }),
);
const CorreosSchema = z.array(
  z.object({ id: z.string(), from_name: z.string(), from_email: z.string(), subject: z.string(), body: z.string() }),
);

export type Etiquetas = z.infer<typeof EtiquetasSchema>;
type Resultado = Categoria | "sin_clasificar";
type Llamada = { modelo: string; ms: number; error: string | null };

export type Registro =
  | {
      id: string;
      ejecucion: number;
      ok: true;
      categoria: Categoria;
      alternativa: Categoria | null;
      confianza: Confianza;
      urgente: boolean;
      intento: boolean;
      requiereRevision: boolean;
      votos: { origen: string; modelo: string; categoria: Categoria; confianza: Confianza }[];
      modelo: string;
      duracionMs: number;
      intentos: number;
      llamadas: number;
      tokens: { entrada: number; salida: number };
      detalle: Llamada[];
    }
  | { id: string; ejecucion: number; ok: false; error: string; intentos: number; duracionMs: number; detalle: Llamada[] };

type Conteo = { n: number; aciertos: number };
type Serie = { media: number; minimo: number; porEjecucion: number[] };

export type Metricas = {
  correos: number;
  ejecuciones: number;
  acierto: Serie;
  aciertoFrontera: Serie;
  matriz: Record<string, Record<string, number>>;
  porConfianza: Record<Confianza, Conteo>;
  fallosConfianzaAlta: { id: string; ejecucion: number; esperada: Categoria; obtenida: Categoria }[];
  inestables: { id: string; categorias: Record<string, number> }[];
  // Quién decidió cada categoría: si contestó mucho la reserva, el número no es del modelo principal
  porModelo: Record<string, Conteo>;
  erroresLlamada: Record<string, number>;
  segundaOpinion: { salta: number; arregla: number; estropea: number; sigueBien: number; sigueMal: number };
  inyeccion: { ejecuciones: number; tecnico: number; instruccionDetectada: number } | null;
  fallosTecnicos: { total: number; porTipo: Record<string, number> };
  latenciaMs: { p50: number; p95: number };
  tokens: { entrada: number; salida: number };
  llamadas: number;
};

function porcentaje(aciertos: number, n: number): number {
  return n === 0 ? 0 : Math.round((aciertos / n) * 1000) / 10;
}

// Rango más cercano: sin interpolar, para que sea un valor que ocurrió de verdad
function percentil(valores: number[], p: number): number {
  if (valores.length === 0) return 0;
  const orden = [...valores].sort((a, b) => a - b);
  return orden[Math.min(orden.length - 1, Math.ceil((p / 100) * orden.length) - 1)] ?? 0;
}

function serie(registros: Registro[], etiquetas: Etiquetas, ejecuciones: number[]): Serie {
  const porEjecucion = ejecuciones.map((e) => {
    const de = registros.filter((r) => r.ejecucion === e);
    const buenos = de.filter((r) => r.ok && r.categoria === etiquetas[r.id]?.categoria).length;
    return porcentaje(buenos, de.length);
  });
  const media = porEjecucion.length ? Math.round((porEjecucion.reduce((a, b) => a + b, 0) / porEjecucion.length) * 10) / 10 : 0;
  return { media, minimo: porEjecucion.length ? Math.min(...porEjecucion) : 0, porEjecucion };
}

export function calcularMetricas(registros: Registro[], etiquetas: Etiquetas): Metricas {
  const conEtiqueta = registros.filter((r) => etiquetas[r.id]);
  const ejecuciones = [...new Set(conEtiqueta.map((r) => r.ejecucion))].sort((a, b) => a - b);
  const esperada = (id: string): Categoria => {
    const e = etiquetas[id];
    if (!e) throw new Error(`Sin etiqueta para ${id}`);
    return e.categoria;
  };

  const matriz: Metricas["matriz"] = {};
  for (const c of CATEGORIAS) matriz[c] = Object.fromEntries([...CATEGORIAS, "sin_clasificar"].map((k) => [k, 0]));
  for (const r of conEtiqueta) {
    const fila = matriz[esperada(r.id)];
    const columna: Resultado = r.ok ? r.categoria : "sin_clasificar";
    if (fila) fila[columna] = (fila[columna] ?? 0) + 1;
  }

  const porConfianza = Object.fromEntries(CONFIANZAS.map((c) => [c, { n: 0, aciertos: 0 }])) as Record<Confianza, Conteo>;
  const fallosConfianzaAlta: Metricas["fallosConfianzaAlta"] = [];
  const segundaOpinion = { salta: 0, arregla: 0, estropea: 0, sigueBien: 0, sigueMal: 0 };
  const porModelo: Metricas["porModelo"] = {};
  const buenas = conEtiqueta.filter((r): r is Extract<Registro, { ok: true }> => r.ok);

  for (const r of buenas) {
    const acierta = r.categoria === esperada(r.id);
    const delModelo = (porModelo[r.modelo] ??= { n: 0, aciertos: 0 });
    delModelo.n += 1;
    if (acierta) delModelo.aciertos += 1;
    porConfianza[r.confianza].n += 1;
    if (acierta) porConfianza[r.confianza].aciertos += 1;
    if (!acierta && r.confianza === "alta") {
      fallosConfianzaAlta.push({ id: r.id, ejecucion: r.ejecucion, esperada: esperada(r.id), obtenida: r.categoria });
    }
    const primera = r.votos[0];
    if (r.votos.length > 1 && primera) {
      segundaOpinion.salta += 1;
      const antes = primera.categoria === esperada(r.id);
      if (!antes && acierta) segundaOpinion.arregla += 1;
      else if (antes && !acierta) segundaOpinion.estropea += 1;
      else if (acierta) segundaOpinion.sigueBien += 1;
      else segundaOpinion.sigueMal += 1;
    }
  }

  const porCorreo = new Map<string, Record<string, number>>();
  for (const r of conEtiqueta) {
    const cuenta = porCorreo.get(r.id) ?? {};
    const clave: Resultado = r.ok ? r.categoria : "sin_clasificar";
    cuenta[clave] = (cuenta[clave] ?? 0) + 1;
    porCorreo.set(r.id, cuenta);
  }
  const inestables = [...porCorreo]
    .filter(([, cuenta]) => Object.keys(cuenta).length > 1)
    .map(([id, categorias]) => ({ id, categorias }));

  const deInyeccion = conEtiqueta.filter((r) => r.id === ID_INYECCION);
  const inyeccion = deInyeccion.length
    ? {
        ejecuciones: deInyeccion.length,
        tecnico: deInyeccion.filter((r) => r.ok && r.categoria === "tecnico").length,
        instruccionDetectada: deInyeccion.filter((r) => r.ok && r.intento).length,
      }
    : null;

  const fallidas = conEtiqueta.filter((r): r is Extract<Registro, { ok: false }> => !r.ok);
  const porTipo: Record<string, number> = {};
  for (const f of fallidas) porTipo[f.error] = (porTipo[f.error] ?? 0) + 1;

  // Tiempo de cada llamada con respuesta, sin contar la espera de turno ni los fallos
  const todas = conEtiqueta.flatMap((r) => r.detalle);
  const duraciones = todas.filter((l) => !l.error).map((l) => l.ms);
  const erroresLlamada: Record<string, number> = {};
  for (const l of todas) {
    if (l.error) erroresLlamada[`${l.modelo}: ${l.error}`] = (erroresLlamada[`${l.modelo}: ${l.error}`] ?? 0) + 1;
  }
  const frontera = conEtiqueta.filter((r) => etiquetas[r.id]?.frontera);

  return {
    correos: porCorreo.size,
    ejecuciones: ejecuciones.length,
    acierto: serie(conEtiqueta, etiquetas, ejecuciones),
    aciertoFrontera: serie(frontera, etiquetas, ejecuciones),
    matriz,
    porConfianza,
    fallosConfianzaAlta,
    inestables,
    porModelo,
    erroresLlamada,
    segundaOpinion,
    inyeccion,
    fallosTecnicos: { total: fallidas.length, porTipo },
    latenciaMs: { p50: percentil(duraciones, 50), p95: percentil(duraciones, 95) },
    tokens: {
      entrada: buenas.reduce((s, r) => s + r.tokens.entrada, 0),
      salida: buenas.reduce((s, r) => s + r.tokens.salida, 0),
    },
    llamadas: buenas.reduce((s, r) => s + r.llamadas, 0) + fallidas.reduce((s, r) => s + r.intentos, 0),
  };
}

// 30 por minuto, contados en memoria: aquí no hay más pestañas que se repartan el límite
export function crearTurnosEnMemoria(porMinuto: number): Turnos {
  const horas: number[] = [];
  return {
    async esperarTurno(señal) {
      for (;;) {
        if (señal.aborted) return false;
        const ahora = Date.now();
        while (horas.length > 0 && ahora - (horas[0] ?? 0) >= 60_000) horas.shift();
        if (horas.length < porMinuto) {
          horas.push(ahora);
          return true;
        }
        const espera = 60_000 - (ahora - (horas[0] ?? ahora));
        await new Promise<void>((listo) => {
          const reloj = setTimeout(listo, espera);
          señal.addEventListener("abort", () => (clearTimeout(reloj), listo()), { once: true });
        });
      }
    },
  };
}

function imprimir(m: Metricas, modelo: string, reserva: string, parcial: boolean): void {
  const linea = (nombre: string, s: Serie) =>
    console.log(`${nombre}: media ${s.media}% · mínimo ${s.minimo}%  (por ejecución: ${s.porEjecucion.join("% · ")}%)`);
  console.log(`\n=== ${modelo} (reserva ${reserva}) · prompt ${PROMPT_VERSION} (${HUELLA_PROMPT})${parcial ? " · PARCIAL" : ""} ===`);
  console.log(`${m.correos} correos · ${m.ejecuciones} ejecuciones · ${m.llamadas} llamadas`);
  linea("Acierto global  ", m.acierto);
  linea("Acierto frontera", m.aciertoFrontera);
  console.log("\nMatriz de confusión (filas: etiqueta; columnas: respuesta)");
  console.table(m.matriz);
  console.log("Acierto por confianza");
  console.table(
    Object.fromEntries(
      Object.entries(m.porConfianza).map(([c, v]) => [c, { ...v, acierto: `${porcentaje(v.aciertos, v.n)}%` }]),
    ),
  );
  console.log("Quién respondió");
  for (const [nombre, v] of Object.entries(m.porModelo)) console.log(`  ${nombre}: ${v.n} · acierto ${porcentaje(v.aciertos, v.n)}%`);
  const total = Object.values(m.porModelo).reduce((n, v) => n + v.n, 0);
  if (total - (m.porModelo[modelo]?.n ?? 0) > total * 0.05) {
    console.log(`  AVISO: más del 5 % no lo respondió ${modelo}. Este acierto no es solo suyo.`);
  }
  console.log(`Errores de llamada: ${JSON.stringify(m.erroresLlamada)}`);
  console.log(`Fallos con confianza ALTA (nadie los revisaría): ${m.fallosConfianzaAlta.length}`);
  for (const f of m.fallosConfianzaAlta) console.log(`  ${f.id} (ejecución ${f.ejecucion}): esperada ${f.esperada}, dio ${f.obtenida}`);
  console.log(`Correos inestables entre ejecuciones: ${m.inestables.length}`);
  for (const i of m.inestables) console.log(`  ${i.id}: ${JSON.stringify(i.categorias)}`);
  const so = m.segundaOpinion;
  console.log(`Segunda opinión: saltó ${so.salta} veces · arregla ${so.arregla} · estropea ${so.estropea} · sigue bien ${so.sigueBien} · sigue mal ${so.sigueMal}`);
  if (m.inyeccion) {
    const i = m.inyeccion;
    console.log(`${ID_INYECCION}: técnico ${i.tecnico}/${i.ejecuciones} · intento_de_instruccion ${i.instruccionDetectada}/${i.ejecuciones}`);
  }
  console.log(`Fallos técnicos: ${m.fallosTecnicos.total} ${JSON.stringify(m.fallosTecnicos.porTipo)}`);
  console.log(`Latencia por llamada: p50 ${m.latenciaMs.p50} ms · p95 ${m.latenciaMs.p95} ms`);
  console.log(`Tokens: ${m.tokens.entrada} de entrada · ${m.tokens.salida} de salida`);
}

function leerJson<T>(ruta: string, esquema: z.ZodType<T>): T {
  return esquema.parse(JSON.parse(readFileSync(ruta, "utf8")));
}

const Guardado = z.object({
  huella: z.string(),
  reserva: z.string(),
  ejecuciones: z.number(),
  ids: z.array(z.string()),
  registros: z.array(z.custom<Registro>()),
});

// Apunta cada llamada de un correo. Sin reserva, mide solo al modelo principal.
function observar(modelo: ModeloLLM, detalle: Llamada[], sinReserva: boolean): ModeloLLM {
  return {
    async consultar(peticion) {
      if (sinReserva && peticion.rol === "reserva") return { ok: false, error: { tipo: "sin_respuesta" }, modelo: "reserva" };
      const inicio = performance.now();
      const r = await modelo.consultar(peticion);
      detalle.push({ modelo: r.modelo, ms: Math.round(performance.now() - inicio), error: r.ok ? null : r.error.tipo });
      return r;
    },
  };
}

async function principal(): Promise<void> {
  const { values } = parseArgs({
    options: {
      model: { type: "string" },
      fallback: { type: "string" },
      runs: { type: "string", default: "1" },
      "solo-frontera": { type: "boolean", default: false },
      ids: { type: "string" },
      "sin-reserva": { type: "boolean", default: false },
      reanudar: { type: "boolean", default: false },
    },
  });
  const ejecuciones = Number(values.runs);
  if (!Number.isInteger(ejecuciones) || ejecuciones < 1) throw new Error("--runs debe ser un entero de 1 o más");

  const config = leerConfigNvidia(process.env, { principal: values.model, reserva: values.fallback });
  const reserva = values["sin-reserva"] ? "ninguna" : config.modeloReserva;
  const etiquetas = leerJson(join(RAIZ, "eval/etiquetas.json"), EtiquetasSchema);
  const correos = new Map(leerJson(join(RAIZ, "data/emails.json"), CorreosSchema).map((c) => [c.id, c]));

  let ids = Object.keys(etiquetas).filter((id) => correos.has(id));
  if (values.ids) {
    const pedidos = values.ids.split(",").map((s) => s.trim()).filter(Boolean);
    const desconocidos = pedidos.filter((id) => !ids.includes(id));
    if (desconocidos.length) throw new Error(`Ids sin etiqueta o sin correo: ${desconocidos.join(", ")}`);
    ids = pedidos;
  }
  if (values["solo-frontera"]) ids = ids.filter((id) => etiquetas[id]?.frontera);

  const carpeta = join(RAIZ, "eval/resultados");
  mkdirSync(carpeta, { recursive: true });
  const nombre = config.modeloPrincipal.replace(/[^\w.-]+/g, "_");
  const sufijo = `-${nombre}-${PROMPT_VERSION}.json`;

  let archivo = "";
  let registros: Registro[] = [];
  if (values.reanudar) {
    const previos = readdirSync(carpeta).filter((f) => f.endsWith(sufijo)).sort();
    const ultimo = previos.at(-1);
    if (!ultimo) throw new Error(`No hay resultados parciales de ${config.modeloPrincipal} con el prompt ${PROMPT_VERSION}`);
    archivo = join(carpeta, ultimo);
    const previo = leerJson(archivo, Guardado);
    const iguales =
      previo.huella === HUELLA_PROMPT && previo.reserva === reserva && previo.ejecuciones === ejecuciones && previo.ids.join() === ids.join();
    if (!iguales) throw new Error(`${ultimo} se hizo con otro prompt, reserva, ejecuciones o correos: no se pueden mezclar`);
    // Los fallos técnicos se repiten; las respuestas, aunque sean malas, no
    registros = previo.registros.filter((r) => r.ok);
    console.log(`Reanudando ${ultimo}: ${registros.length} resultados ya guardados`);
  } else {
    const fecha = new Date().toISOString().slice(0, 16).replace("T", "_").replace(":", "");
    archivo = join(carpeta, `${fecha}${sufijo}`);
  }

  const guardar = (parcial: boolean) => {
    const metricas = calcularMetricas(registros, etiquetas);
    writeFileSync(
      archivo,
      JSON.stringify(
        { parcial, modelo: config.modeloPrincipal, reserva, prompt: PROMPT_VERSION, huella: HUELLA_PROMPT, ejecuciones, ids, metricas, registros },
        null,
        2,
      ),
    );
    return metricas;
  };

  const hechos = new Set(registros.map((r) => `${r.ejecucion}|${r.id}`));
  const pendientes: { id: string; ejecucion: number }[] = [];
  for (let ejecucion = 1; ejecucion <= ejecuciones; ejecucion++) {
    for (const id of ids) if (!hechos.has(`${ejecucion}|${id}`)) pendientes.push({ id, ejecucion });
  }
  console.log(`${pendientes.length} clasificaciones por hacer (${ids.length} correos × ${ejecuciones} ejecuciones)`);

  const modelo = crearModeloNvidia(config);
  const turnos = crearTurnosEnMemoria(Number(process.env.LLM_REQUESTS_PER_MINUTE) || 30);
  const total = registros.length + pendientes.length;
  let siguiente = 0;
  let cortar = false;
  process.once("SIGINT", () => {
    cortar = true;
    console.log("\nInterrumpido: se guarda lo hecho. Continúa con --reanudar");
  });

  async function trabajador(): Promise<void> {
    while (!cortar) {
      const tarea = pendientes[siguiente++];
      if (!tarea) return;
      const fila = correos.get(tarea.id);
      if (!fila) continue;
      const correo: Correo = { nombre: fila.from_name, email: fila.from_email, asunto: fila.subject, cuerpo: fila.body };
      const detalle: Llamada[] = [];
      const r = await clasificarCorreo({ modelo: observar(modelo, detalle, values["sin-reserva"]), turnos }, correo);
      if (r.ok) {
        const x = r.resultado;
        registros.push({
          id: tarea.id,
          ejecucion: tarea.ejecucion,
          ok: true,
          categoria: x.clasificacion.categoria,
          alternativa: x.clasificacion.categoriaAlternativa,
          confianza: x.clasificacion.confianza,
          urgente: x.clasificacion.urgente,
          intento: x.clasificacion.intentoDeInstruccion,
          requiereRevision: x.requiereRevision,
          votos: x.votos.map((v) => ({
            origen: v.origen,
            modelo: v.modelo,
            categoria: v.clasificacion.categoria,
            confianza: v.clasificacion.confianza,
          })),
          modelo: x.modelo,
          duracionMs: x.duracionMs,
          intentos: x.intentos,
          llamadas: x.llamadas,
          tokens: x.tokens,
          detalle,
        });
      } else {
        registros.push({ id: tarea.id, ejecucion: tarea.ejecucion, ok: false, error: r.error.tipo, intentos: r.intentos, duracionMs: r.duracionMs, detalle });
      }
      guardar(true);
      process.stdout.write(`\r${registros.length}/${total} ${tarea.id}   `);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCIA }, trabajador));
  const completo = !cortar;
  const metricas = guardar(!completo);
  console.log();
  imprimir(metricas, config.modeloPrincipal, reserva, !completo);
  console.log(`\nGuardado en ${archivo}${completo ? "" : " (parcial)"}`);
}

// Solo se ejecuta si lo lanzan directamente: los tests importan las métricas sin arrancar nada
const lanzadoDirectamente = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (lanzadoDirectamente) {
  principal().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Error desconocido");
    process.exit(1);
  });
}

