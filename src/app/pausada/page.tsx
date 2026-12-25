import { redirect } from "next/navigation";
import { getSession, homeFor } from "@/lib/session";
import { AccountNotice } from "@/components/shell/account-notice";

export const metadata = { title: "Cuenta en pausa" };

export default async function Page() {
  const s = await getSession();
  if (!s) redirect("/ingresar");
  const home = homeFor(s);
  if (home !== "/pausada") redirect(home);
  return (
    <AccountNotice title="Tu cuenta está en pausa">
      Tu historial está guardado. Para volver a entrar, escribile a tu entrenador y pedile que la reactive.
    </AccountNotice>
  );
}
