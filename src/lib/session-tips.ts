import { tracksLoad } from "@/lib/programs";
import { loadTip, type MyMaxes, type OwnMax } from "@/lib/intensity";

type TipItem = { reps: string | null; load: string | null; notes: string | null; exercises: { id: string; name: string; category: string | null; equipment: string[] } | null };

/**
 * La nota del entrenador arranca indicándolo sin peso («sin peso», «Sin peso, pie de atrás en un banco»).
 * Tiene que ser la indicación completa: «sin peso en el talón» o «si molesta, sin peso» no cuentan.
 */
const NO_WEIGHT = /^\s*(sin (peso|carga|kilos|pesas|mancuernas)|solo (con )?(el )?peso corporal)\s*($|[.,;:()\n·–—-])/i;

/** El ejercicio se hace con peso (no solo con el cuerpo): ahí se muestran los kilos sugeridos y el recuadro para anotarlos. */
export function withWeight(it: TipItem) {
  const ex = it.exercises;
  if (NO_WEIGHT.test(it.notes ?? "")) return false;
  if (!ex || !tracksLoad(ex.category, it.load)) return false;
  const bodyOnly = ex.equipment.length > 0 && ex.equipment.every((e) => e === "Solo peso corporal");
  return !bodyOnly && !/sin peso/i.test(ex.name);
}

/** Ayuda con el % de cada ejercicio: kilos sugeridos con los pesos del mes y lo que anotó el alumno. */
export function tipMaker(pct: number | null, maxes: MyMaxes, own: Record<string, OwnMax>) {
  return (it: TipItem) =>
    pct && withWeight(it) ? loadTip({ pct, reps: it.reps, name: it.exercises?.name, maxes, own: it.exercises ? own[it.exercises.id] : null }) : null;
}
