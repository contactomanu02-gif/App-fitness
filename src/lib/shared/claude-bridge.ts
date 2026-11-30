// Parte de "claude-bridge" que se puede usar en el navegador: sin zod, para que la app pese menos en el celular.
// Las validaciones de formularios (zod) quedan en src/lib/claude-bridge.ts, que además re-exporta todo esto.

export const FORMAT = "fitness-approach/1";

/** Saca el JSON del texto pegado (con o sin ```json ... ```, con texto alrededor). */
export function extractJson(raw: string): unknown {
  const fenced = [...raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((m) => m[1]).find((b) => b.trim().startsWith("{"));
  const body = fenced ?? raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
  if (!body.trim()) throw new Error("no_json");
  // Comillas tipográficas que a veces aparecen al copiar desde el celular
  return JSON.parse(body.replace(/[“”]/g, '"'));
}

// ---------- nombres de ejercicios → biblioteca ----------

export const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export type LibraryExercise = { id: string; name: string; org_id: string | null };

// ---------- texto para Claude ----------

export type ExportInput = {
  athlete?: {
    first_name: string;
    age: number | null;
    sex: string | null;
    height_cm: number | null;
    weight_kg: number | null;
    sport: string | null;
    level: string | null;
    goals: string | null;
    training_days: string[];
    sessions_per_week: number | null;
    equipment: string[];
    notes: string | null;
    sportFields: { label: string; value: string }[];
    injuries: { body_area: string; severity: string; status: string; description: string | null; limitations: string | null }[];
    assessment: { date: string; notes: string | null; lines: string[] } | null;
    /** Último test de máximos (1RM real o estimado) que tomó el entrenador. */
    maxTest?: { date: string; lines: string[] } | null;
    recent: { done: number; planned: number; avgRpe: number | null; pains: string[]; comments: string[]; loads: string[] } | null;
    competitions?: { title: string; start: string; end: string; weeksAway: number; location: string | null; importance?: number }[];
    /** Plan semana por semana que ya revisó el entrenador (fase y % según la importancia de cada torneo). */
    plan?: { week: number; from: string; phase: string; pct: number; comps: string[] }[];
  };
  library: { category: string; names: string[] }[];
};

const EXAMPLE = `{
  "formato": "${FORMAT}",
  "tipo": "planificacion",
  "nombre": "Pretemporada golf — 8 semanas",
  "objetivo": "Mejorar rotación de torso y potencia",
  "bloques": [
    {
      "nombre": "Base",
      "semanas": 4,
      "intensidad_por_semana": [70, 75, 80, 60],
      "sesiones": [
        {
          "dia": 1,
          "nombre": "Fuerza · día 1",
          "ejercicios": [
            { "ejercicio": "Sentadilla goblet", "grupo": 1, "series": 3, "reps": "8-10" },
            { "ejercicio": "Press Pallof", "grupo": 1, "series": 3, "reps": "10 por lado" }
          ]
        },
        { "semana": 4, "dia": 3, "nombre": "Test de potencia", "ejercicios": [ { "ejercicio": "Salto al cajón", "series": 4, "reps": "3" } ] }
      ]
    }
  ]
}`;

export function buildExport(input: ExportInput, request?: string) {
  const L: string[] = [];
  L.push("Sos mi asistente para armar entrenamientos (soy preparador físico; mis alumnos son deportistas, sobre todo golfistas). Lo que armes lo reviso yo antes de dárselo al alumno.");
  L.push("");
  const a = input.athlete;
  if (a) {
    L.push("## Alumno");
    const basics = [
      a.first_name,
      a.age !== null ? `${a.age} años` : null,
      a.sex,
      a.height_cm ? `${a.height_cm} cm` : null,
      a.weight_kg ? `${a.weight_kg} kg` : null,
      a.sport,
      a.level ? `nivel ${a.level}` : null,
    ].filter(Boolean);
    L.push(`- ${basics.join(" · ")}`);
    if (a.training_days.length || a.sessions_per_week) L.push(`- Disponibilidad: ${[a.sessions_per_week ? `${a.sessions_per_week} sesiones por semana` : null, a.training_days.length ? `días ${a.training_days.join(", ")}` : null].filter(Boolean).join(", ")}`);
    if (a.goals) L.push(`- Objetivos: ${a.goals}`);
    for (const f of a.sportFields) L.push(`- ${f.label}: ${f.value}`);
    if (a.notes) L.push(`- Notas: ${a.notes}`);
    L.push("");
    L.push("## Lesiones y molestias");
    if (!a.injuries.length) L.push("- Ninguna cargada.");
    for (const i of a.injuries)
      L.push(`- ${i.body_area} (${i.severity}, ${i.status.replace("_", " ")})${i.description ? `: ${i.description}` : ""}${i.limitations ? `. Limitaciones: ${i.limitations}` : ""}`);
    L.push("");
    L.push("## Calendario competitivo (próximos 6 meses)");
    if (!a.competitions?.length) L.push("- No tiene competencias cargadas. Si te parece importante saberlo, preguntame antes de armar la planificación.");
    for (const c of a.competitions ?? [])
      L.push(`- ${c.title}: ${c.start}${c.end !== c.start ? ` al ${c.end}` : ""} (en ${c.weeksAway} ${c.weeksAway === 1 ? "semana" : "semanas"})${c.location ? `, ${c.location}` : ""}${c.importance ? ` — importancia ${c.importance}/5` : ""}`);
    L.push("");
    if (a.plan?.length) {
      L.push("## Plan por semanas hacia las competencias (respetá la fase y el % de cada semana)");
      for (const w of a.plan) L.push(`- Semana ${w.week} (desde ${w.from}): ${w.phase}, ${w.pct}%${w.comps.length ? `. Torneo: ${w.comps.join(", ")}` : ""}`);
      L.push("");
    }
    if (a.assessment) {
      L.push(`## Última evaluación física (${a.assessment.date})`);
      for (const l of a.assessment.lines) L.push(`- ${l}`);
      if (a.assessment.notes) L.push(`- Notas: ${a.assessment.notes}`);
      L.push("");
    }
    if (a.maxTest) {
      L.push(`## Test de máximos (${a.maxTest.date}) — 1RM; la app calcula los kilos de cada % con esto`);
      for (const l of a.maxTest.lines) L.push(`- ${l}`);
      L.push("");
    }
    if (a.recent) {
      L.push("## Últimas 4 semanas");
      L.push(`- Sesiones hechas: ${a.recent.done} de ${a.recent.planned} agendadas${a.recent.avgRpe !== null ? `; esfuerzo promedio ${a.recent.avgRpe}/10` : ""}.`);
      for (const p of a.recent.pains) L.push(`- Dolor reportado: ${p}`);
      for (const c of a.recent.comments) L.push(`- Comentario del alumno: ${c}`);
      if (a.recent.loads.length) L.push(`- Cargas recientes: ${a.recent.loads.join("; ")}`);
      L.push("");
    }
  }
  L.push("## Mi biblioteca de ejercicios (usá solo estos nombres, escritos igual)");
  for (const g of input.library) L.push(`- ${g.category}: ${g.names.join("; ")}`);
  L.push("");
  L.push("## Planificá según el calendario competitivo");
  L.push("- Cada competencia tiene una importancia de 1 a 5. Las de 4 y 5 se preparan: fuerza lejos de la fecha, potencia al acercarse, descarga la semana previa, semana de torneo con sesiones cortas y activación el día antes, y una semana más liviana después.");
  L.push("- Las de 3: mantener la semana del torneo, sin descarga previa. Las de 1 y 2 son de rodaje: entrena normal y solo afloja el día anterior; no sacrifiques carga por ellas.");
  L.push("- Mirá el calendario completo: ordená los bloques hacia atrás desde la competencia más importante.");
  L.push("- La semana de competencia: sesiones cortas de mantenimiento y activación, nada que deje fatiga. Después de competir, una semana más liviana antes de volver a cargar.");
  L.push("- Si hay varias competencias seguidas, priorizá mantener y no intentes picos en todas. Decime qué semanas quedan pegadas a una competencia.");
  L.push("");
  L.push("## Reglas de mis rutinas");
  L.push("- Toda sesión empieza con un bloque de zona media (abdominales y espinales).");
  L.push("- Toda sesión: 30 abdominales + 20 espinales por 3 vueltas. Entrada en calor sin caminatas.");
  L.push("- Sesiones full body o de tren inferior: entrada en calor con sentadillas sin peso y estocadas frontales y laterales sin peso.");
  L.push("- Sesiones de solo tren superior: nada de sentadillas ni estocadas; entrada en calor de tren superior (dislocaciones de hombro con palo, activación escapular en pared, rotadores externos con banda, movilidad de columna torácica).");
  L.push("- Bloques siempre de 3 o 4 ejercicios. Sin gemelos. Mucho ejercicio básico combinado con máquinas y poleas.");
  L.push("- Que entre de verdad en el tiempo de la sesión, contando los descansos (en la app no se escriben, pero existen): cada serie con carga lleva unos 60 s de cambio, y los básicos piden 90 s de pausa bajo 70 %, 2 min hasta 79 %, 3 min hasta 84 % y 3 a 5 min desde 85 %, más las series de aproximación.");
  L.push("- Más fuerza y poca movilidad: la entrada en calor es de 3 ejercicios y UNA sola vuelta (unos 3 minutos); el calor específico lo dan las series de aproximación del primer básico. La zona media y la entrada en calor juntas no pueden llevar más de unos 12 minutos.");
  L.push("- En los bloques de trabajo van solo ejercicios de fuerza (y en sesiones de potencia, saltos y lanzamientos). Nada de movilidad, activación ni core (Pallof, planchas, leñadores, rotadores con banda, libro abierto): la zona media ya está en el primer bloque.");
  L.push("- En 60 minutos: hipertrofia (hasta 74 %) → mínimo 9 ejercicios de fuerza en 3 bloques de 3 (el último bloque con 2 vueltas si hace falta para que entre). Fuerza 75-84 % → 9 si entran, si no 6 (2 bloques de 3). Fuerza máxima (85 % o más) → un bloque de 4 con los 2 básicos pesados y 2 complementarios, y un segundo bloque de 3 si entra. Sesiones de 45 min → 6 ejercicios de fuerza; de 30 min → 3.");
  L.push("- Que se trabajen todos los músculos, sobre todo en hipertrofia: tren superior → pecho, espalda, hombros, bíceps y tríceps; tren inferior → cuádriceps, isquiotibiales, glúteos y aductores; full body → piernas (cuádriceps e isquiotibiales), pecho, espalda y hombros.");
  L.push("- Nombres de ejercicios como en el gimnasio; decí «pelota», nunca «balón».");
  L.push("");
  L.push("## Cómo responder");
  L.push("1. Primero explicame en pocas líneas por qué elegiste cada cosa (esto queda entre nosotros).");
  L.push("2. Después, la rutina en UN bloque ```json con este formato exacto, para que la pueda cargar en mi app:");
  L.push("   - \"tipo\": \"sesion\" (una sola sesión, con \"ejercicios\" directamente) o \"planificacion\" (con \"bloques\").");
  L.push("   - En una planificación, cada sesión lleva \"dia\" (1 = lunes … 7 = domingo). Sin \"semana\" se repite en todas las semanas del bloque; con \"semana\": n va solo esa semana (usalo para progresiones).");
  L.push("   - \"grupo\" es el número de bloque (1, 2, 3…): los ejercicios seguidos con el mismo número forman un bloque. Nombrá los bloques con números, nunca con letras.");
  L.push("   - La intensidad de la fuerza va en % por semana (\"intensidad_por_semana\" en cada bloque, una por semana) o por sesión (\"intensidad\"). No pongas kilos, descansos ni RPE: los ejercicios son siempre los mismos y lo que cambia es el %.");
  L.push("   - Las sesiones duran 60 minutos salvo que te pida otra cosa (\"duracion_min\").");
  L.push("   - \"reps\" y \"tempo\" son texto libre.");
  L.push("   - Las \"notas\" de cada ejercicio las lee el alumno: escribilas como se las diría yo, cortas y en castellano rioplatense.");
  L.push("");
  L.push("Ejemplo del formato:");
  L.push("```json");
  L.push(EXAMPLE);
  L.push("```");
  L.push("");
  L.push("## Lo que te pido");
  L.push(request?.trim() || "(escribí acá lo que necesitás: por ejemplo, «una planificación de 6 semanas, 3 días por semana, 60 minutos, foco en rotación y potencia»)");
  return L.join("\n");
}
