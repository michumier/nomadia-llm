const ZONA = "Europe/Madrid";

const completa = new Intl.DateTimeFormat("es-ES", {
  timeZone: ZONA,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const corta = new Intl.DateTimeFormat("es-ES", { timeZone: ZONA, day: "numeric", month: "short" });

const hora = new Intl.DateTimeFormat("es-ES", { timeZone: ZONA, hour: "numeric", hourCycle: "h23" });

// Siempre en hora de Madrid, la vea quien la vea y la formatee el servidor o el navegador:
// así el HTML del servidor y el del navegador coinciden.
export function fechaHora(iso: string): string {
  const fecha = new Date(iso);
  return Number.isNaN(fecha.getTime()) ? "Fecha desconocida" : completa.format(fecha);
}

export function fechaCorta(iso: string): string {
  const fecha = new Date(iso);
  return Number.isNaN(fecha.getTime()) ? "—" : corta.format(fecha);
}

export function saludo(ahora: Date): "Buenos días" | "Buenas tardes" | "Buenas noches" {
  const h = Number(hora.format(ahora));
  if (h >= 6 && h < 14) return "Buenos días";
  if (h >= 14 && h < 21) return "Buenas tardes";
  return "Buenas noches";
}

const horaMinuto = new Intl.DateTimeFormat("es-ES", { timeZone: ZONA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function horaCorta(iso: string): string {
  const fecha = new Date(iso);
  return Number.isNaN(fecha.getTime()) ? "—" : horaMinuto.format(fecha);
}

const diaLargo = new Intl.DateTimeFormat("es-ES", { timeZone: ZONA, weekday: "long", day: "numeric", month: "long", year: "numeric" });

export function fechaLarga(fecha: Date): string {
  return diaLargo.format(fecha);
}
