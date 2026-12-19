import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Nomadia",
  description: "Correos de soporte clasificados y repartidos entre los equipos de Nomadia Travel.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
