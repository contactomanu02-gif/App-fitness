import { redirect } from "next/navigation";

/** Los grupos ahora se ven y se crean arriba de todo en Alumnos. */
export default function Page() {
  redirect("/panel/alumnos#grupos");
}
