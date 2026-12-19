"use client";

import { useActionState, useState } from "react";
import { entrar, type EstadoLogin } from "@/app/login/acciones";
import { USUARIOS_DEMO, type UsuarioDemo } from "@/nucleo/dominio/usuarios-demo";

const INICIAL: EstadoLogin = { error: null };

const COLOR_CATEGORIA = {
  reservas: "var(--res)",
  facturacion: "var(--fac)",
  incidencias: "var(--inc)",
  tecnico: "var(--tec)",
} as const;

const ETIQUETA_CATEGORIA = {
  reservas: "reservas",
  facturacion: "facturación",
  incidencias: "incidencias",
  tecnico: "técnico",
} as const;

function etiqueta(usuario: UsuarioDemo): string {
  return usuario.categoria ? ETIQUETA_CATEGORIA[usuario.categoria] : "admin";
}

export function FormularioLogin() {
  const [estado, accion, enCurso] = useActionState(entrar, INICIAL);
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");

  const elegir = (usuario: UsuarioDemo) => {
    setCorreo(usuario.email);
    setClave(usuario.password);
  };

  return (
    <form className="panel" action={accion}>
      <h2>Entrar</h2>
      <label className="campo">
        <span>Correo</span>
        <input
          name="correo"
          type="email"
          autoComplete="username"
          placeholder="nombre@nomadia.example"
          value={correo}
          onChange={(e) => setCorreo(e.target.value)}
          required
        />
      </label>
      <label className="campo">
        <span>Contraseña</span>
        <input
          name="clave"
          type="password"
          autoComplete="current-password"
          placeholder="••••••••"
          value={clave}
          onChange={(e) => setClave(e.target.value)}
          required
        />
      </label>
      <p className="error" role="alert" aria-live="polite">
        {estado.error}
      </p>
      <button className="btn primario ancho" type="submit" disabled={enCurso}>
        {enCurso ? "Entrando…" : "Entrar"}
      </button>

      <div className="demo">
        <div className="etiqueta">Usuarios de demostración · elige uno</div>
        <div className="personas">
          {USUARIOS_DEMO.map((usuario) => (
            <button
              key={usuario.email}
              type="button"
              className="persona"
              aria-pressed={correo === usuario.email}
              onClick={() => elegir(usuario)}
            >
              <span
                className="avatar"
                style={{ background: usuario.categoria ? COLOR_CATEGORIA[usuario.categoria] : "var(--ink)" }}
              >
                {usuario.nombre.slice(0, 1)}
              </span>
              {usuario.nombre.split(" ")[0]} <small>{etiqueta(usuario)}</small>
            </button>
          ))}
        </div>
      </div>
    </form>
  );
}
