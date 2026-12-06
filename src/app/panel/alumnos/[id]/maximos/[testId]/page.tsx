import Link from "@/components/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireStaff } from "@/lib/session";
import { longDate } from "@/lib/dates";
import { fullName } from "@/lib/utils";
import { ConfirmAction } from "@/components/confirm-action";
import { MaxTestForm } from "@/components/max-test/max-test-form";
import { athleteMaxTests, maxTestFormData } from "@/lib/max-test-data";
import { deleteMaxTest, saveMaxTest } from "../actions";

export const metadata = { title: "Test de máximos" };

export default async function Page({ params }: { params: Promise<{ id: string; testId: string }> }) {
  const { id, testId } = await params;
  const { supabase, org } = await requireStaff();
  const [{ data: a }, tests] = await Promise.all([
    supabase.from("athletes").select("id, first_name, last_name").eq("id", id).eq("org_id", org.id).maybeSingle(),
    athleteMaxTests(supabase, id),
  ]);
  const test = tests.find((t) => t.id === testId);
  if (!a || !test) notFound();
  const { library, rows } = await maxTestFormData(supabase, org.id, tests, test);
  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/panel/alumnos/${id}/maximos`} className="inline-flex items-center gap-1 text-sm text-muted-fg hover:text-fg">
        <ChevronLeft size={16} /> Test de máximos
      </Link>
      <div className="mt-2 mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="kicker text-muted-fg">{fullName(a)}</p>
          <h1 className="mt-1 text-3xl">Test del {longDate(test.tested_on)}</h1>
        </div>
        <ConfirmAction
          label="Borrar test"
          variant="ghost"
          question="Se borra este test y los kilos vuelven a salir del anterior. ¿Seguro?"
          confirmLabel="Borrar"
          onConfirm={deleteMaxTest.bind(null, id, testId)}
        />
      </div>
      <MaxTestForm action={saveMaxTest.bind(null, id, testId)} initial={{ date: test.tested_on, notes: test.notes, rows }} library={library} submitLabel="Guardar cambios" />
    </div>
  );
}
