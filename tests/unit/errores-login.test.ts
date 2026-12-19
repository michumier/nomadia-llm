import { describe, expect, it } from "vitest";
import { MENSAJES_LOGIN, mensajeDeErrorLogin } from "../../src/adaptadores/supabase/errores-login";

describe("mensajes de error del login", () => {
  it("credenciales malas", () => {
    expect(mensajeDeErrorLogin({ status: 400, code: "invalid_credentials", name: "AuthApiError" })).toBe(
      MENSAJES_LOGIN.credenciales,
    );
  });

  it("demasiados intentos", () => {
    expect(mensajeDeErrorLogin({ status: 429, code: "over_request_rate_limit" })).toBe(MENSAJES_LOGIN.demasiadosIntentos);
    expect(mensajeDeErrorLogin({ status: 429 })).toBe(MENSAJES_LOGIN.demasiadosIntentos);
  });

  it("fallo de conexión o servicio caído", () => {
    expect(mensajeDeErrorLogin({ name: "AuthRetryableFetchError", status: 0 })).toBe(MENSAJES_LOGIN.conexion);
    expect(mensajeDeErrorLogin({ status: 502 })).toBe(MENSAJES_LOGIN.conexion);
  });

  it("cualquier otro error da un mensaje genérico, sin detalles internos", () => {
    expect(mensajeDeErrorLogin({})).toBe(MENSAJES_LOGIN.generico);
    expect(mensajeDeErrorLogin({ status: 422, code: "validation_failed" })).toBe(MENSAJES_LOGIN.generico);
  });

  it("los cuatro mensajes son distintos", () => {
    expect(new Set(Object.values(MENSAJES_LOGIN)).size).toBe(4);
  });
});
