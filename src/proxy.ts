import type { NextRequest } from "next/server";
import { actualizarSesion } from "@/adaptadores/supabase/proxy-sesion";

export async function proxy(request: NextRequest) {
  return actualizarSesion(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
