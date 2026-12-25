import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/database.types";
import { HOME_COOKIE, HOME_MAX_AGE, homeCookie, loadHome, readHomeCookie } from "@/lib/home";

const PROTECTED = ["/panel", "/app", "/cuenta", "/bienvenida", "/pausada"];

const FRESH = "private, no-cache, must-revalidate";
const FIXED = /^\/($|acceso\/|recuperar$|actualizar-clave$|privacidad$|terminos$)/;

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet) => {
          toSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // getClaims verifica el token sin ir a Supabase (y lo renueva si venció), así cada página carga más rápido.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims?.sub ?? null;

  const path = request.nextUrl.pathname;
  if (!user && PROTECTED.some((p) => path === p || path.startsWith(p + "/"))) {
    const url = request.nextUrl.clone();
    url.pathname = "/ingresar";
    url.search = `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }

  // Abrir la app con la sesión iniciada: directo a su inicio, sin armar antes la portada.
  if (user && path === "/") {
    const saved = readHomeCookie(request.cookies.get(HOME_COOKIE)?.value, user);
    const home = saved ?? (await loadHome(supabase, user));
    // Si la base no respondió: /app igual manda a cada uno a su lugar (y muestra el error si sigue caída).
    const url = new URL(home ?? "/app", request.url);
    const redirect = NextResponse.redirect(url);
    // La sesión pudo renovarse recién: hay que mandar esas cookies también en la redirección.
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    if (!saved && (home === "/panel" || home === "/app")) {
      redirect.cookies.set(HOME_COOKIE, homeCookie(user, home), {
        httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", path: "/", maxAge: HOME_MAX_AGE,
      });
    }
    redirect.headers.set("Cache-Control", "private, no-store");
    return redirect;
  }

  // Ingresar es igual para todos: se entrega una copia fija (src/app/(auth)/entrar), sin armarla en cada
  // visita. Con «next» (volver a una pantalla puntual después de entrar) la arma el servidor, como siempre.
  if (path === "/ingresar" && (request.method === "GET" || request.method === "HEAD") && !request.nextUrl.searchParams.get("next")) {
    const rol = request.nextUrl.searchParams.get("rol");
    const url = request.nextUrl.clone();
    url.pathname = `/entrar/${rol === "entrenador" || rol === "alumno" ? rol : "todos"}`;
    const rewrite = NextResponse.rewrite(url, { request });
    response.cookies.getAll().forEach((c) => rewrite.cookies.set(c));
    rewrite.headers.set("Cache-Control", FRESH);
    return rewrite;
  }
  // Las pantallas fijas salen con permiso para que el navegador las reuse sin preguntar: sin esto, quien
  // acaba de iniciar sesión podía volver a ver la portada guardada en vez de ir a su inicio.
  if (FIXED.test(path)) response.headers.set("Cache-Control", FRESH);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|manifest.webmanifest|manifest-profesor.webmanifest|sw.js|abrir.html|offline.html|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
