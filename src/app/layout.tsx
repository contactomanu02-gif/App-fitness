import { NavProgress } from "@/components/nav-progress";
import type { Metadata, Viewport } from "next";
import { Archivo, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "@/components/theme";
import { ServiceWorkerRegister } from "@/components/sw-register";
import { AppUpdater } from "@/components/app-updater";
import { ZoomLock } from "@/components/zoom-lock";
import { Splash } from "@/components/brand/splash";
import { ATHLETE_APP } from "@/lib/pwa";
import "./globals.css";

// Archivo: una sola familia variable (ancho 62–125) para texto, títulos condensados y números
const sans = Archivo({ variable: "--font-body", subsets: ["latin"], axes: ["wdth"], style: ["normal", "italic"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Fitness Approach", template: "%s · Fitness Approach" },
  description: "Planificación y seguimiento de entrenamiento para entrenadores y alumnos.",
  ...ATHLETE_APP,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Zoom fijo (pedido de Manu): sin pellizcar ni zoom automático al tocar un campo en iPhone
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#0b0b0b",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-AR" suppressHydrationWarning>
      <body className={`${sans.variable} ${mono.variable} min-h-dvh font-sans antialiased`}>
        <Splash />
        <ThemeProvider>{children}</ThemeProvider>
        <NavProgress />
        <ServiceWorkerRegister />
        <AppUpdater />
        <ZoomLock />
      </body>
    </html>
  );
}
