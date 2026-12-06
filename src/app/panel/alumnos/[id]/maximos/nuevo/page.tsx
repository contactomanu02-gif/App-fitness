import Link from "@/components/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireStaff } from "@/lib/session";
import { todayISO } from "@/lib/dates";
import { fullName } from "@/lib/utils";
import { MaxTestForm } from "@/components/max-test/max-test-form";
import { athleteMaxTests, maxTestFormData } from "@/lib/max-test-data";
import { saveMaxTest } from "../actions";

export const metadata = { title: "Cargar test de máximos" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, org } = await requireStaff();
  const [{ data: a }, tests] = await Promise.all([
    supabase.from("athletes").select("id, first_name, last_name").eq("id", id).eq("org_id", org.id).maybeSingle(),
    athleteMaxTests(supabase, id),
  ]);
  if (!a) notFound();
  const { library, rows } = await maxTestFormData(supabase, org.id, tests, null);
  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/panel/alumnos/${id}/maximos`} className="inline-flex items-center gap-1 text-sm text-muted-fg hover:text-fg">
        <ChevronLeft size={16} /> Test de máximos
      </Link>
      <h1 className="mt-2 text-3xl">Cargar test de máximos</h1>
      <p className="mt-1 mb-5 text-sm text-muted-fg">{fullName(a)}. Con esto se calculan los kilos de cada % en sus sesiones.</p>
      <MaxTestForm action={saveMaxTest.bind(null, id, null)} initial={{ date: todayISO(), notes: null, rows }} library={library} />
    </div>
  );
}
