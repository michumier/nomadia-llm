// Lectura de las variables públicas de Supabase. La clave secreta se lee en cliente-servicio.ts, que es solo de servidor.
export function leer(nombre: string): string {
  const valor = process.env[nombre];
  if (!valor) {
    throw new Error(`Falta la variable de entorno ${nombre}. Copia .env.example a .env.local y rellénala.`);
  }
  return valor;
}

export function urlSupabase(): string {
  return leer("NEXT_PUBLIC_SUPABASE_URL");
}

export function clavePublica(): string {
  return leer("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
}
