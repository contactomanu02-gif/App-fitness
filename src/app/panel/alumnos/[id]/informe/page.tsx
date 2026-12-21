import Link from "@/components/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireStaff } from "@/lib/session";
import { loadTests } from "@/lib/assessment-data";
import { ensureMonthChallenges, monthChallenges } from "@/lib/progress-data";
import { addDays, isValidMonth, monthLabel, shiftMonth, todayISO, tzOf } from "@/lib/dates";
import { isOptional, tournamentWeeks } from "@/lib/streak";
import { buildReport, defaultReportMonth, monthEnd, type ReportSession } from "@/lib/report";
import { fullName, whatsappUrl } from "@/lib/utils";
import { ReportSheet, type ReportAssessment } from "@/components/report/report-sheet";
import { PdfBar, ReportToolbar } from "@/components/report/report-toolbar";
import { ShareCard } from "@/components/report/share-card";
import { LIFT_LOOKBACK_DAYS, buildMonthCard, liftRecordEntries, suggestedNote, type KgEntry } from "@/lib/month-card";
import "./informe.css";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ mes?: string }> };

const pickMonth = (v: string | undefined) => (isValidMonth(v) && v <= todayISO().slice(0, 7) ? v : defaultReportMonth());

export async function generateMetadata({ params, searchParams }: Props) {
  const [{ id }, { mes }] = await Promise.all([params, searchParams]);
  const { supabase } = await requireStaff();
  const { data } = await supabase.from("athletes").select("first_name, last_name").eq("id", id).maybeSingle();
  // El título es el nombre que propone el navegador al guardar el PDF.
  return { title: { absolute: data ? `Informe ${monthLabel(pickMonth(mes))} - ${fullName(data)}` : "Informe mensual" } };
}

const SESSION_COLS = "date, status, duration_min, session_rpe, comment, pain, pain_area, pain_level, workouts(name)";

export default async function Page({ params, searchParams }: Props) {
  const [{ id }, { mes }] = await Promise.all([params, searchParams]);
  const { supabase, org, profile } = await requireStaff();
  const month = pickMonth(mes);
  const first = `${month}-01`;
  const last = monthEnd(month);
  const prev = shiftMonth(month, -1);
  const kilosFrom = addDays(first, -LIFT_LOOKBACK_DAYS);

  const { data: a } = await supabase
    .from("athletes")
    .select("id, org_id, first_name, last_name, birth_date, level, phone, created_at, timezone, sports!athletes_sport_id_fkey(name)")
    .eq("id", id)
    .eq("org_id", org.id)
    .maybeSingle();
  if (!a) notFound();
  const today = todayISO(undefined, tzOf(a));

  await ensureMonthChallenges(org.id, first);
  const [{ data: sessions }, { data: prevSessions }, { data: lifts }, challenges, { data: evs }, tests, { data: events }, { data: injuries }, { data: torneoEvs }, { data: logs }, { data: maxTests }] = await Promise.all([
    supabase.from("scheduled_workouts").select(SESSION_COLS).eq("athlete_id", id).gte("date", first).lte("date", last).order("date"),
    supabase.from("scheduled_workouts").select(SESSION_COLS).eq("athlete_id", id).gte("date", `${prev}-01`).lte("date", monthEnd(prev)),
    supabase.from("lift_records").select("month, lift, weight_kg, reps").eq("athlete_id", id).lte("month", first).order("month"),
    monthChallenges(supabase, org.id, id, first),
    supabase
      .from("assessments")
      .select("id, date, assessment_results(test_id, side, value, passed)")
      .eq("athlete_id", id)
      .lte("date", last)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(2),
    loadTests(supabase, org.id, { includeArchived: true }),
    supabase
      .from("calendar_events")
      .select("title, start_date, end_date, location")
      .eq("athlete_id", id)
      .eq("kind", "torneo")
      .gte("end_date", first)
      .order("start_date")
      .limit(12),
    supabase.from("injuries").select("body_area, status, limitations").eq("athlete_id", id).neq("status", "resuelta"),
    // Semanas de torneo de este mes y el anterior: ahí registrar es opcional.
    supabase.from("calendar_events").select("start_date, end_date").eq("athlete_id", id).eq("kind", "torneo").gte("end_date", addDays(`${prev}-01`, -7)).lte("start_date", last),
    // Kilos anotados al cerrar sesiones y en los tests: de ahí sale «Tus kilos» de la imagen.
    supabase
      .from("set_logs")
      .select("load_kg, reps, feel, exercises(name), scheduled_workouts!inner(date)")
      .eq("athlete_id", id)
      .not("load_kg", "is", null)
      .gte("scheduled_workouts.date", kilosFrom)
      .lte("scheduled_workouts.date", last)
      .limit(1000),
    supabase.from("max_test_results").select("weight_kg, reps, exercises(name), max_tests!inner(tested_on)").eq("athlete_id", id).gte("max_tests.tested_on", kilosFrom).lte("max_tests.tested_on", last),
  ]);
  const torneos = tournamentWeeks(torneoEvs ?? []);

  const toRow = (r: NonNullable<typeof sessions>[number]): ReportSession => ({ ...r, name: r.workouts?.name ?? "Sesión", optional: isOptional(r, torneos) });
  const report = buildReport({
    month,
    today,
    sessions: (sessions ?? []).map(toRow),
    prevSessions: (prevSessions ?? []).map(toRow),
    lifts: (lifts ?? []).map((l) => ({ ...l, weight_kg: Number(l.weight_kg) })),
    challenges: challenges.map((c) => ({ id: c.id, title: c.title, points: c.points, steps: c.steps, done: c.done })),
  });

  const [cur, before] = (evs ?? []).map((e) => ({
    id: e.id,
    date: e.date,
    res: e.assessment_results.map((r) => ({ ...r, value: r.value === null ? null : Number(r.value) })),
  }));
  const assessment: ReportAssessment | null = cur ? { current: cur, previous: before ?? null, tests } : null;

  const entries: KgEntry[] = [
    ...liftRecordEntries(lifts ?? []),
    ...(logs ?? []).flatMap((l) => (l.exercises ? [{ date: l.scheduled_workouts.date, name: l.exercises.name, kg: Number(l.load_kg), reps: l.reps, feel: l.feel }] : [])),
    ...(maxTests ?? []).flatMap((t) => (t.exercises ? [{ date: t.max_tests.tested_on, name: t.exercises.name, kg: Number(t.weight_kg), reps: t.reps }] : [])),
  ];
  const card = buildMonthCard({ report, name: fullName(a), firstName: a.first_name, today, entries, competitions: events ?? [] });
  const note = suggestedNote(card);
  const noteKey = `informe-nota:${fullName(a)}:${month}`;

  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(today.slice(0, 7), -i));

  return (
    <div className="rp-page">
      <div className="rp-toolbar mx-auto mb-4 max-w-[210mm] space-y-3 print:hidden">
        <div className="flex items-center justify-between gap-3 text-sm text-muted-fg">
          <Link href={`/panel/alumnos/${id}`} className="inline-flex items-center gap-1 hover:text-fg">
            <ChevronLeft size={16} /> {fullName(a)}
          </Link>
          <Link href={`/panel/alumnos/informes?mes=${month}`} className="hover:text-fg">
            Todos los informes
          </Link>
        </div>
        <ReportToolbar
          month={month}
          months={months.map((m) => ({ v: m, label: monthLabel(m) }))}
          basePath={`/panel/alumnos/${id}/informe`}
        />
        <ShareCard card={card} athleteId={id} noteKey={noteKey} suggested={note} coach={profile?.full_name ?? null} chat={whatsappUrl(a.phone)} />
        <PdfBar />
      </div>
      <ReportSheet
        report={report}
        athlete={{
          name: fullName(a),
          sport: a.sports?.name ?? null,
          level: a.level,
          birthDate: a.birth_date,
        }}
        coachName={profile?.full_name ?? null}
        orgName={org.name}
        today={today}
        assessment={assessment}
        competitions={(events ?? []).slice(0, 4)}
        injuries={injuries ?? []}
        noteKey={noteKey}
        suggestedNote={note}
      />
    </div>
  );
}
