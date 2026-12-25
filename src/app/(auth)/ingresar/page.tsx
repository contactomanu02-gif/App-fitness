import { SignInScreen } from "./sign-in-screen";

export const metadata = { title: "Ingresar" };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; rol?: string }> }) {
  const { next, rol } = await searchParams;
  return <SignInScreen rol={rol} next={next} />;
}
