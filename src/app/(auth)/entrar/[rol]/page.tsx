import { SignInScreen } from "../../ingresar/sign-in-screen";

// Copia fija de «Ingresar»: el middleware la entrega en /ingresar (la dirección no cambia).
// Se arma una vez por publicación y no gasta cálculo del servidor en cada visita.
export const metadata = { title: "Ingresar" };
export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => [{ rol: "todos" }, { rol: "alumno" }, { rol: "entrenador" }];

export default async function Page({ params }: { params: Promise<{ rol: string }> }) {
  const { rol } = await params;
  return <SignInScreen rol={rol === "todos" ? undefined : rol} />;
}
