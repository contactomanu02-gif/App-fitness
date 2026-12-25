import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import fixedPages from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

// Las pantallas fijas (portada, ingresar, privacidad…) se guardan como archivos y se entregan sin
// cargar el servidor completo de Next: gastan mucho menos cálculo (plan gratis de Cloudflare).
// Después de construir hay que correr «opennextjs-cloudflare populateCache local» (copia esos
// archivos); si faltara ese paso la app anda igual, solo que el servidor las arma en cada visita.
export default defineCloudflareConfig({ incrementalCache: fixedPages, enableCacheInterception: true });
