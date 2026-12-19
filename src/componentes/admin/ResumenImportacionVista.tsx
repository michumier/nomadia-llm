import type { ResumenImportacion } from "@/nucleo/casos/importar-correos";

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export function ResumenImportacionVista({ resumen }: Readonly<{ resumen: ResumenImportacion }>) {
  return (
    <div className="resumen-importacion" role="status">
      <p className="resumen-cifras">
        <span><b>{resumen.leidos}</b> leídos</span>
        <span><b>{resumen.nuevos}</b> nuevos</span>
        <span><b>{resumen.repetidos}</b> repetidos</span>
        <span className={resumen.distintos > 0 ? "alerta" : undefined}><b>{resumen.distintos}</b> distintos</span>
        <span className={resumen.erroneos > 0 ? "alerta" : undefined}><b>{resumen.erroneos}</b> con error</span>
      </p>
      {resumen.idsDistintos.length > 0 && (
        <p>
          <strong>{plural(resumen.idsDistintos.length, "id ya existía", "ids ya existían")} con otro contenido.</strong> Se conserva lo
          guardado y no se sobrescribe: {resumen.idsDistintos.join(", ")}.
        </p>
      )}
      {resumen.errores.length > 0 && (
        <>
          <p>
            <strong>{plural(resumen.erroneos, "correo no se ha importado", "correos no se han importado")}</strong>; el resto sí:
          </p>
          <ul>
            {resumen.errores.map((e) => (
              <li key={e.posicion}>
                Posición {e.posicion}
                {e.id ? `, ${e.id}` : ""}: {e.motivo}
              </li>
            ))}
            {resumen.erroresOmitidos > 0 && <li>…y {resumen.erroresOmitidos} más</li>}
          </ul>
        </>
      )}
    </div>
  );
}
