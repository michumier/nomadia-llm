import { createHash, timingSafeEqual } from "node:crypto";

// Compara en tiempo constante. Se comparan los hashes para que la longitud tampoco se note.
export function secretoCoincide(recibido: string | null | undefined, esperado: string | null | undefined): boolean {
  if (!recibido || !esperado) return false;
  const a = createHash("sha256").update(recibido).digest();
  const b = createHash("sha256").update(esperado).digest();
  return timingSafeEqual(a, b);
}

// «Authorization: Bearer <secreto>»
export function secretoDeCabecera(autorizacion: string | null): string | null {
  const m = /^Bearer (.+)$/.exec(autorizacion ?? "");
  return m?.[1] ?? null;
}
