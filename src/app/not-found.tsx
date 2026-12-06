import Link from "@/components/link";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "No encontrado" };

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-sm flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="font-display text-2xl uppercase">No encontramos esta página</h1>
      <p className="text-sm text-muted-fg">Puede que se haya borrado o que el enlace esté incompleto.</p>
      <Link href="/" className={`mt-2 ${buttonVariants({ variant: "primary" })}`}>
        Ir al inicio
      </Link>
    </div>
  );
}
