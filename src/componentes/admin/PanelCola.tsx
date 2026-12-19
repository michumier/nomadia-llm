"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useCola } from "./ProveedorCola";
import { ResumenImportacionVista } from "./ResumenImportacionVista";

// Importación y progreso en directo. El bucle que clasifica vive en ProveedorCola (layout de /admin).
export function PanelCola() {
  const { estado, fase, aviso, resumen, subiendo, procesar, pausar, importar, actualizar } = useCola();

  // El estado del layout puede venir de hace rato (otra pestaña, un alta manual, el despertador)
  useEffect(() => {
    void actualizar();
  }, [actualizar]);

  // Con el bucle parado, otro puede estar clasificando (un alta manual, otra pestaña): se mira cada poco
  const router = useRouter();
  const otroTrabajando = fase === "parado" && estado.procesando > 0;
  useEffect(() => {
    if (!otroTrabajando) return;
    const reloj = setInterval(() => void actualizar().then(() => router.refresh()), 5_000);
    return () => clearInterval(reloj);
  }, [otroTrabajando, actualizar, router]);

  const enEspera = estado.pendientes;
  const porcentaje = estado.total === 0 ? 0 : Math.round((estado.clasificados / estado.total) * 100);
  const trabajando = fase !== "parado";

  return (
    <section aria-labelledby="importacion-titulo" className="panel-cola">
      <h2 id="importacion-titulo" className="sec-titulo">Importación</h2>
      <p className="panel-ayuda">
        Los correos entran en crudo y los clasifica el modelo. Puedes importar los de ejemplo o subir otro archivo JSON con el mismo formato.
      </p>
      <div className="panel-cola__acciones">
        <button
          type="button"
          className="btn primario"
          disabled={subiendo}
          onClick={() => void importar(() => fetch("/api/importar?archivo=defecto", { method: "POST" }))}
        >
          {subiendo ? "Importando…" : "Importar los correos por defecto"}
        </button>
        <label className={`btn${subiendo ? " desactivado" : ""}`}>
          Subir un archivo JSON
          <input
            className="solo-lectores"
            type="file"
            accept="application/json,.json"
            disabled={subiendo}
            onChange={(e) => {
              const archivo = e.target.files?.[0];
              e.target.value = "";
              if (archivo) {
                void importar(() =>
                  fetch("/api/importar", { method: "POST", headers: { "Content-Type": "application/json" }, body: archivo }),
                );
              }
            }}
          />
        </label>
      </div>

      {estado.total === 0 ? (
        <p className="vacio-panel">Todavía no hay correos. Importa los de ejemplo para ver la mesa en marcha.</p>
      ) : (
        <>
          <div
            role="progressbar"
            aria-label="Correos clasificados"
            aria-valuemin={0}
            aria-valuemax={estado.total}
            aria-valuenow={estado.clasificados}
            className="barra-cola"
          >
            <div style={{ width: `${porcentaje}%` }} />
          </div>
          <p className="progreso-texto" aria-live="polite">
            <strong>{estado.clasificados}</strong> de {estado.total} clasificados · <strong>{enEspera}</strong> pendientes ·{" "}
            <strong>{estado.procesando}</strong> procesando · <strong>{estado.fallidos}</strong> sin clasificar
            {estado.reintentoProgramado > 0 ? ` (${estado.reintentoProgramado} con reintento automático)` : ""}
          </p>
        </>
      )}

      {!trabajando && estado.disponibles > 0 && (
        <p className="fila-continuar">
          Quedan {estado.disponibles} por clasificar.{" "}
          <button type="button" className="btn pequeno" onClick={procesar}>
            Continuar
          </button>
        </p>
      )}
      {trabajando && (
        <p className="fila-continuar" aria-live="polite">
          {fase === "pausando" ? "Pausando al terminar el lote…" : "Clasificando…"}{" "}
          {fase === "pausando" ? (
            <button type="button" className="btn pequeno" onClick={procesar}>
              Continuar
            </button>
          ) : (
            <button type="button" className="btn pequeno" onClick={pausar}>
              Pausar
            </button>
          )}
        </p>
      )}

      {aviso && (
        <p className={`aviso-panel ${aviso.tipo}`} role={aviso.tipo === "error" ? "alert" : "status"}>
          {aviso.texto}
        </p>
      )}
      {resumen && <ResumenImportacionVista resumen={resumen} />}
    </section>
  );
}
