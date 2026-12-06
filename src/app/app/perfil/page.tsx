import { requireAthlete } from "@/lib/session";
import { Bandage, Bell } from "lucide-react";
import { Card } from "@/components/ui/card";
import { InjuryForm } from "@/components/athletes/injury-form";
import { InjuryList } from "@/components/athletes/injury-list";
import { PushToggle } from "@/components/push-toggle";
import { DAYS, LEVELS, labelOf } from "@/lib/athletes";
import { ageFrom, cn, fullName, initials } from "@/lib/utils";
import { PhotoPicker } from "@/components/athletes/photo-picker";
import { photoUrls } from "@/lib/athlete-photo";
import { reportInjury } from "../actions";

export const metadata = { title: "Perfil" };

function Stat({ value, unit, label }: { value: React.ReactNode; unit?: string; label: string }) {
  return (
    <div className="rounded-md bg-white/[0.07] px-2 py-2 text-center">
      <dd className="font-display text-[24px] leading-none font-extrabold tabular-nums">
        {value}
        {unit ? <span className="ml-0.5 text-xs font-semibold text-white/60">{unit}</span> : null}
      </dd>
      <dt className="mt-1 text-[10px] font-semibold tracking-wider text-white/50 uppercase">{label}</dt>
    </div>
  );
}

export default async function Page() {
  const { athlete: a, supabase } = await requireAthlete();
  const [{ data: injuries }, { data: sportProfile }, { data: fields }, photos] = await Promise.all([
    supabase.from("injuries").select("*").eq("athlete_id", a.id).order("created_at", { ascending: false }),
    a.sport_id
      ? supabase.from("athlete_sport_profiles").select("values").eq("athlete_id", a.id).eq("sport_id", a.sport_id).maybeSingle()
      : Promise.resolve({ data: null }),
    a.sport_id
      ? supabase.from("sport_fields").select("key, label, unit, field_type, sort_order").eq("sport_id", a.sport_id).order("sort_order")
      : Promise.resolve({ data: [] as { key: string; label: string; unit: string | null; field_type: string; sort_order: number }[] }),
    photoUrls(supabase, [a.photo_path]),
  ]);
  const values = (sportProfile?.values ?? {}) as Record<string, unknown>;
  const age = ageFrom(a.birth_date);

  const extra = (fields ?? []).filter((f) => f.field_type !== "long_text" && values[f.key] !== undefined && values[f.key] !== "");
  const stats = [
    age !== null ? { k: "edad", value: age, label: "Años" } : null,
    a.height_cm ? { k: "altura", value: (a.height_cm / 100).toFixed(2).replace(".", ","), label: "Altura" } : null,
    a.weight_kg ? { k: "peso", value: a.weight_kg, unit: "kg", label: "Peso" } : null,
    ...extra.map((f) => ({ k: f.key, value: String(values[f.key]), unit: f.unit ?? undefined, label: f.label })),
  ].filter(Boolean) as { k: string; value: React.ReactNode; unit?: string; label: string }[];
  const sub = [a.sports?.name, labelOf(LEVELS, a.level)].filter(Boolean).join(" · ");

  return (
    <div className="space-y-3 pt-2">
      <Card className="notch-lg hero-brand relative overflow-hidden border-transparent px-5 pt-6 pb-5 text-center text-white" data-testid="carnet">
        <p className="sr-only">Tu perfil</p>
        <PhotoPicker
          orgId={a.org_id}
          athleteId={a.id}
          initials={initials(a.first_name, a.last_name)}
          url={a.photo_path ? (photos.get(a.photo_path) ?? null) : null}
          stacked
        />
        <h1 className="mt-2 text-[34px] leading-none">{fullName(a)}</h1>
        {sub ? <p className="mt-1.5 font-condensed text-xs font-bold tracking-[0.2em] text-white/60 uppercase">{sub}</p> : null}
        {stats.length ? (
          <dl className={cn("mt-4 grid gap-2", stats.length >= 3 ? "grid-cols-3" : stats.length === 2 ? "grid-cols-2" : "grid-cols-1")} aria-label="Mi ficha">
            {stats.map((st) => (
              <Stat key={st.k} value={st.value} unit={st.unit} label={st.label} />
            ))}
          </dl>
        ) : (
          <p className="mt-4 text-sm text-white/60">Tu entrenador completa tus datos.</p>
        )}
        <ul className="mt-3 flex justify-center gap-1.5" aria-label="Días que entrenás">
          {DAYS.map((d) => {
            const on = a.training_days.includes(d.v);
            return (
              <li key={d.v} className={cn("grid h-6 w-6 -skew-x-[8deg] place-items-center rounded-[3px] text-[11px] font-bold", on ? "bg-accent text-white" : "bg-white/10 text-white/40")} title={d.label}>
                <span aria-hidden>{d.label[0]}</span>
                <span className="sr-only">{d.label}{on ? "" : " (no)"}</span>
              </li>
            );
          })}
        </ul>
        {a.goals ? <p className="mt-3 text-sm whitespace-pre-line text-white/75 italic">«{a.goals}»</p> : null}
      </Card>

      <Card id="avisos" className="flex items-start gap-3 p-4">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-accent-soft text-accent">
          <Bell size={18} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">Avisos en el celular</h2>
          <div className="mt-1">
            <PushToggle description="Te avisamos los días que tenés entrenamiento." />
          </div>
        </div>
      </Card>

      <Card id="molestias" className="flex items-start gap-3 p-4">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-accent-soft text-accent">
          <Bandage size={18} aria-hidden />
        </span>
        <div className="min-w-0 flex-1 space-y-3">
          <h2 className="font-semibold">Molestias y lesiones</h2>
          <InjuryForm action={reportInjury} openLabel="Avisar una molestia" withLimitations={false} />
          <InjuryList injuries={injuries ?? []} />
        </div>
      </Card>
    </div>
  );
}
