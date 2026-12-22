import type { Metadata } from "next";

const IOS_SPLASH: [number, number, number][] = [
  [440, 956, 3], [420, 912, 3], [402, 874, 3], [430, 932, 3], [393, 852, 3], [428, 926, 3], [390, 844, 3],
  [375, 812, 3], [414, 896, 3], [414, 896, 2], [375, 667, 2], [414, 736, 3],
];

// Pantalla negra al abrir desde el ícono en iPhone (si no, iOS muestra blanco hasta que carga)
const startupImage = IOS_SPLASH.map(([w, h, d]) => ({
  url: `/splash/ios-${w * d}x${h * d}.png`,
  media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${d}) and (orientation: portrait)`,
}));

/**
 * Lo que el celular usa al «Agregar a inicio»: nombre e ícono. El alumno y el entrenador tienen
 * cada uno el suyo, para distinguirlos cuando los dos están instalados en el mismo celular.
 */
function installable(title: string, manifest: string, appleIcon: string) {
  return {
    applicationName: title,
    // Archivo fijo (public/): Cloudflare lo entrega directo, sin gastar cálculo del servidor
    manifest,
    appleWebApp: { capable: true, title, statusBarStyle: "black-translucent", startupImage },
    icons: { icon: [{ url: "/favicon.ico", sizes: "any" }, { url: "/icons/favicon-64.png", type: "image/png" }], apple: appleIcon },
  } satisfies Metadata;
}

export const ATHLETE_APP = installable("Fitness Approach", "/manifest.webmanifest", "/icons/apple-touch-icon.png");
export const COACH_APP = installable("FA Profesor", "/manifest-profesor.webmanifest", "/icons/profesor-180.png");
