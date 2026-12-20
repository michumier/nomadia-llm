"use client";

import Link from "next/link";
import { useActionState } from "react";
import { crearAlta, type EstadoAlta } from "@/app/(app)/admin/nuevo/acciones";

const INICIAL: EstadoAlta = { ok: false };

export function FormularioAlta() {
  const [estado, accion, pendiente] = useActionState(crearAlta, INICIAL);
  const error = (c: keyof NonNullable<EstadoAlta["errores"]>) => estado.errores?.[c];
  const campoError = (c: keyof NonNullable<EstadoAlta["errores"]>) => (error(c) ? `error-${c}` : undefined);
  return (
    // La clave vuelve a pintar el formulario en cada respuesta: vacío si salió bien, con lo escrito si falló
    <form action={accion} className="formulario-alta" key={estado.envio ?? 0} aria-busy={pendiente}>
      <label className="campo">
        <span>Nombre del remitente</span>
        <input name="nombre" required maxLength={200} defaultValue={estado.valores?.nombre} aria-invalid={!!error("nombre")} aria-describedby={campoError("nombre")} />
        {error("nombre") && <small id="error-nombre" className="error">{error("nombre")}</small>}
      </label>
      <label className="campo">
        <span>Correo del remitente</span>
        <input name="email" type="email" required maxLength={254} defaultValue={estado.valores?.email} aria-invalid={!!error("email")} aria-describedby={campoError("email")} />
        {error("email") && <small id="error-email" className="error">{error("email")}</small>}
      </label>
      <label className="campo">
        <span>Asunto</span>
        <input name="asunto" required maxLength={300} defaultValue={estado.valores?.asunto} aria-invalid={!!error("asunto")} aria-describedby={campoError("asunto")} />
        {error("asunto") && <small id="error-asunto" className="error">{error("asunto")}</small>}
      </label>
      <label className="campo">
        <span>Cuerpo del correo</span>
        <textarea name="cuerpo" required rows={9} defaultValue={estado.valores?.cuerpo} aria-invalid={!!error("cuerpo")} aria-describedby={campoError("cuerpo")} />
        {error("cuerpo") && <small id="error-cuerpo" className="error">{error("cuerpo")}</small>}
      </label>
      <div className="acciones-alta">
        <button className="btn primario" disabled={pendiente}>
          {pendiente ? "Creando…" : "Crear ticket"}
        </button>
        <p className="estado-alta" role={estado.ok ? "status" : "alert"} aria-live="polite">
          {estado.mensaje}
          {estado.ticket ? <> <Link href={`/tickets/${estado.ticket}`}>Ver el ticket</Link></> : null}
        </p>
      </div>
    </form>
  );
}
