import type { CookieOptionsWithName } from "@supabase/ssr";

// La sesión solo la lee el servidor (el navegador no usa Supabase directamente), así que las cookies
// no necesitan ser visibles para JavaScript.
export const OPCIONES_COOKIE: CookieOptionsWithName = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
};
