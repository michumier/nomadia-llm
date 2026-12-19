"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ResumenImportacion } from "@/nucleo/casos/importar-correos";
import {
  mensajeDeParada,
  SEGUIMIENTO_INICIAL,
  siguientePaso,
  type EstadoCola,
  type ResumenLote,
  type Seguimiento,
} from "@/nucleo/dominio/cola";
import { useAvisar } from "../Avisos";

export type Fase = "parado" | "trabajando" | "pausando";
export type AvisoCola = { tipo: "ok" | "aviso" | "error"; texto: string };
export type ResultadoPeticion = { ok: true } | { ok: false; mensaje: string };

type ValorCola = {
  estado: EstadoCola;
  fase: Fase;
  aviso: AvisoCola | null;
  resumen: ResumenImportacion | null;
  subiendo: boolean;
  procesar: () => void;
  pausar: () => void;
  // Lanza una petición que deja correos en la cola (importar o reiniciar) y empieza a clasificarlos
  importar: (peticion: () => Promise<Response>) => Promise<ResultadoPeticion>;
  actualizar: () => Promise<void>;
};

const Contexto = createContext<ValorCola | null>(null);

export function useCola(): ValorCola {
  const valor = useContext(Contexto);
  if (!valor) throw new Error("useCola solo funciona dentro de ProveedorCola");
  return valor;
}

async function leerError(r: Response): Promise<string> {
  const cuerpo: unknown = await r.json().catch(() => null);
  if (typeof cuerpo === "object" && cuerpo !== null && "mensaje" in cuerpo && typeof cuerpo.mensaje === "string") {
    return cuerpo.mensaje;
  }
  return `Error ${r.status}`;
}

const SIN_CONEXION = "No se pudo conectar con el servidor.";

type RespuestaLote =
  | { ok: true; lote: ResumenLote; estado: EstadoCola }
  // `definitivo`: sin sesión o sin permiso, insistir no sirve
  | { ok: false; definitivo: boolean; mensaje: string };

async function pedirLote(): Promise<RespuestaLote> {
  try {
    const r = await fetch("/api/clasificar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (!r.ok) return { ok: false, definitivo: r.status === 401 || r.status === 403, mensaje: await leerError(r) };
    return { ok: true, ...((await r.json()) as { lote: ResumenLote; estado: EstadoCola }) };
  } catch {
    // Sin red, o una respuesta que no se puede leer
    return { ok: false, definitivo: false, mensaje: SIN_CONEXION };
  }
}

const pausa = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms));

// El bucle de clasificación vive en el layout de /admin: sigue al pasar de una pantalla del admin a otra.
// Pide un lote tras otro mientras quede trabajo y se detiene si todo son fallos o si otra pestaña tiene la cola.
// Con la página abierta dos veces, cada pestaña reserva tickets distintos (la base reparte con «skip locked»).
export function ProveedorCola({ estadoInicial, children }: Readonly<{ estadoInicial: EstadoCola; children: React.ReactNode }>) {
  const router = useRouter();
  const avisar = useAvisar();
  const [estado, setEstado] = useState(estadoInicial);
  const [fase, setFase] = useState<Fase>("parado");
  const [aviso, setAviso] = useState<AvisoCola | null>(null);
  const [resumen, setResumen] = useState<ResumenImportacion | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const pararPedido = useRef(false);
  const activo = useRef(false);
  const montado = useRef(true);

  const procesar = useCallback(() => {
    // Si estaba pausando, pulsar «Continuar» anula la pausa: el mismo bucle sigue
    if (activo.current) {
      pararPedido.current = false;
      setFase("trabajando");
      return;
    }
    activo.current = true;
    pararPedido.current = false;
    setFase("trabajando");
    setAviso(null);
    void (async () => {
      let seguimiento: Seguimiento = SEGUIMIENTO_INICIAL;
      let erroresRed = 0;
      try {
        while (!pararPedido.current) {
          const r = await pedirLote();
          if (!r.ok) {
            erroresRed += 1;
            if (r.definitivo || erroresRed >= 3) {
              setAviso({ tipo: "error", texto: r.mensaje });
              return;
            }
            await pausa(2_000);
            continue;
          }
          erroresRed = 0;
          const { lote, estado: nuevo } = r;
          setEstado(nuevo);
          // Los tableros y listas se ponen al día según avanza
          if (lote.clasificados + lote.fallidos > 0) router.refresh();
          const paso = siguientePaso(seguimiento, lote, nuevo);
          seguimiento = paso.seguimiento;
          if (!paso.seguir) {
            const bien = paso.motivo === "terminado" && nuevo.fallidos === 0;
            setAviso({
              tipo: bien ? "ok" : paso.motivo === "terminado" ? "aviso" : "error",
              texto: mensajeDeParada(paso.motivo, nuevo),
            });
            router.refresh();
            return;
          }
          if (paso.esperarMs > 0) await pausa(paso.esperarMs);
        }
        router.refresh();
      } finally {
        activo.current = false;
        setFase("parado");
      }
    })();
  }, [router]);

  const pausar = useCallback(() => {
    pararPedido.current = true;
    setFase("pausando");
  }, []);

  const actualizar = useCallback(async () => {
    try {
      const r = await fetch("/api/clasificar");
      if (r.ok) setEstado(((await r.json()) as { estado: EstadoCola }).estado);
    } catch {
      // Sin red se queda el último estado conocido
    }
  }, []);

  const importar = useCallback(
    async (peticion: () => Promise<Response>): Promise<ResultadoPeticion> => {
      setSubiendo(true);
      setAviso(null);
      setResumen(null);
      try {
        const r = await peticion();
        if (!r.ok) {
          const mensaje = await leerError(r);
          setAviso({ tipo: "error", texto: mensaje });
          return { ok: false, mensaje };
        }
        setResumen((await r.json()) as ResumenImportacion);
        await actualizar();
        router.refresh();
        procesar();
        return { ok: true };
      } catch {
        setAviso({ tipo: "error", texto: SIN_CONEXION });
        return { ok: false, mensaje: SIN_CONEXION };
      } finally {
        setSubiendo(false);
      }
    },
    [actualizar, procesar, router],
  );

  // Reanudable: al abrir el admin sigue donde se dejó. Una sola vez: un refresco de la página no lo reinicia.
  useEffect(() => {
    montado.current = true;
    if (estadoInicial.disponibles > 0 || estadoInicial.procesando > 0) procesar();
    return () => {
      montado.current = false;
      // En desarrollo React simula un desmontaje y vuelve a montar al instante: solo cuenta si sigue desmontado
      setTimeout(() => {
        if (montado.current) return;
        pararPedido.current = true;
        if (activo.current) {
          avisar({ tipo: "aviso", texto: "Has salido de administración: la clasificación seguirá sola, pero más despacio." });
        }
      }, 0);
    };
    // Solo al montar: estadoInicial cambia con cada refresco del servidor y no debe relanzar nada
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const valor = useMemo<ValorCola>(
    () => ({ estado, fase, aviso, resumen, subiendo, procesar, pausar, importar, actualizar }),
    [estado, fase, aviso, resumen, subiendo, procesar, pausar, importar, actualizar],
  );
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}
