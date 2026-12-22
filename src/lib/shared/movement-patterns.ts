/**
 * Patrón de movimiento de cada ejercicio, para ofrecer variantes que tengan sentido
 * («¿No podés hacerlo?»): una sentadilla se cambia por otro ejercicio de rodilla, un press
 * plano por otro empuje horizontal, nunca por algo de otra parte del cuerpo.
 *
 * Se deduce del nombre (reglas en orden, de lo más específico a lo más general) y, si el
 * nombre no dice nada (ejercicio propio del entrenador), de la categoría + grupo muscular.
 */

export type Region = "pierna" | "superior" | "zona_media" | "potencia" | "movilidad" | "general";

type PatternDef = { label: string; region: Region; related: Pattern[] };

const DEFS = {
  // Piernas
  rodilla: { label: "Piernas: sentadilla, prensa, estocadas", region: "pierna", related: ["aductores", "gluteo"] },
  bisagra: { label: "Piernas: peso muerto y bisagra de cadera", region: "pierna", related: ["isquios", "gluteo"] },
  gluteo: { label: "Glúteos: puentes, hip thrust, patadas", region: "pierna", related: ["bisagra", "abductores"] },
  abductores: { label: "Glúteo medio: abducción y minibanda", region: "pierna", related: ["gluteo"] },
  aductores: { label: "Aductores", region: "pierna", related: ["rodilla"] },
  isquios: { label: "Isquiotibiales: flexión de rodilla", region: "pierna", related: ["bisagra"] },
  gemelos: { label: "Gemelos", region: "pierna", related: ["rodilla"] },
  // Tren superior
  empuje_h: { label: "Pecho: press y flexiones", region: "superior", related: ["pecho_aislado"] },
  pecho_aislado: { label: "Pecho: aperturas", region: "superior", related: ["empuje_h"] },
  empuje_v: { label: "Hombros: press por encima de la cabeza", region: "superior", related: ["hombro_aislado"] },
  hombro_aislado: { label: "Hombros: vuelos y elevaciones", region: "superior", related: ["empuje_v"] },
  escapular: { label: "Hombro posterior y manguito rotador", region: "superior", related: ["traccion_h"] },
  traccion_v: { label: "Espalda: dominadas y polea al pecho", region: "superior", related: ["traccion_h"] },
  traccion_h: { label: "Espalda: remos", region: "superior", related: ["traccion_v", "escapular"] },
  biceps: { label: "Bíceps", region: "superior", related: [] },
  triceps: { label: "Tríceps", region: "superior", related: [] },
  antebrazo: { label: "Antebrazos y muñeca", region: "superior", related: ["acarreo"] },
  acarreo: { label: "Caminatas con peso", region: "superior", related: ["antebrazo"] },
  // Zona media
  abdominales: { label: "Abdominales", region: "zona_media", related: ["core_antiext"] },
  core_antiext: { label: "Planchas y estabilidad de tronco", region: "zona_media", related: ["abdominales", "core_antirot"] },
  core_antirot: { label: "Antirrotación y plancha lateral", region: "zona_media", related: ["core_antiext", "rotacion_core"] },
  rotacion_core: { label: "Rotación de tronco", region: "zona_media", related: ["core_antirot"] },
  espinales: { label: "Espinales (zona lumbar)", region: "zona_media", related: ["core_antiext"] },
  // Potencia
  salto: { label: "Saltos", region: "potencia", related: ["potencia_cadera"] },
  potencia_cadera: { label: "Potencia de cadera (swing, lanzamientos hacia arriba)", region: "potencia", related: ["salto"] },
  rotacional_pot: { label: "Lanzamientos rotacionales", region: "potencia", related: ["swing"] },
  potencia_arriba: { label: "Slams y lanzamientos por encima de la cabeza", region: "potencia", related: ["rotacional_pot"] },
  pase_pecho: { label: "Pases de pecho y empuje explosivo", region: "potencia", related: ["empuje_h"] },
  swing: { label: "Swing de golf con velocidad", region: "potencia", related: ["rotacional_pot"] },
  // Movilidad
  mov_hombro: { label: "Movilidad de hombros", region: "movilidad", related: ["mov_toracica"] },
  mov_toracica: { label: "Movilidad de columna y tórax", region: "movilidad", related: ["mov_hombro", "mov_cadera"] },
  mov_cadera: { label: "Movilidad de cadera", region: "movilidad", related: ["mov_pierna", "mov_toracica"] },
  mov_pierna: { label: "Movilidad de piernas y tobillos", region: "movilidad", related: ["mov_cadera"] },
  // Otros
  equilibrio: { label: "Equilibrio", region: "general", related: [] },
  velocidad: { label: "Velocidad y cambios de dirección", region: "general", related: [] },
  cardio: { label: "Cardio", region: "general", related: [] },
} satisfies Record<string, { label: string; region: Region; related: string[] }>;

export type Pattern = keyof typeof DEFS;
export const PATTERNS: Record<Pattern, PatternDef> = DEFS as Record<Pattern, PatternDef>;

/** Reglas por nombre (sin tildes, minúsculas). El orden importa: la primera que coincide gana. */
const NAME_RULES: [RegExp, Pattern][] = [
  // Zona media
  [/^abdominal (rotacional|bicicleta)|russian twist|lenador|rotacion de torso/, "rotacion_core"],
  [/^abdominal|crunch|elevacion de piernas|toques? de talon/, "abdominales"],
  [/pallof|plancha lateral|antirrotacion/, "core_antirot"],
  [/copenhague/, "aductores"],
  [/remo en plancha/, "traccion_h"],
  [/triceps en plancha/, "triceps"],
  [/plancha|rueda abdominal|dead ?bug|escalador|respiracion/, "core_antiext"],
  [/superman|nadador|bird ?dog|extension lumbar|espinales/, "espinales"],
  [/suitcase|granjero|farmer|caminata con peso/, "acarreo"],
  // Potencia y velocidad
  [/swing ruso|swing con giro|cargada|lanzamiento desde abajo|lanzamiento hacia atras|vertical hacia arriba|pecho con salto|kettlebell swing/, "potencia_cadera"],
  [/rotacional|lanzamiento lateral|rotacion explosiva|remo explosivo/, "rotacional_pot"],
  [/swing|drill del paso|drill de bombeo/, "swing"],
  [/slam|por encima de la cabeza/, "potencia_arriba"],
  [/pase de pecho|lanzamiento de pecho|flexiones con salto|press de pecho explosivo/, "pase_pecho"],
  [/salto|\bcmj\b|skater|pliometri/, "salto"],
  [/sprint|cambio de direccion|desplazamiento lateral|escalera de coordinacion/, "velocidad"],
  [/burpee|\bcinta\b|circuito|trote|bicicleta fija|eliptico|soga/, "cardio"],
  // Movilidad
  [/estiramiento de (hombro|pecho|dorsal)|durmiente|dislocaciones|nino con elevacion/, "mov_hombro"],
  [/libro abierto|open book|rotacion toracica|gato.?vaca|rotacion con palo|disociacion|cervical/, "mov_toracica"],
  [/90\/90|rotacion interna de cadera|psoas|figura 4|mariposa|basculacion|rotacion de pelvis|sentadilla profunda con apertura|world.?s greatest|postura del nino/, "mov_cadera"],
  [/estiramiento de (cuadriceps|isquiotibiales|gemelos)|movilidad de tobillo|toque de pies|sentadilla profunda con palo/, "mov_pierna"],
  // Hombro posterior / manguito
  [/rotacion externa|rotadores externos|face pull|y-t-w|activacion escapular|retraccion de menton|extension de hombro|pajaros|vuelos posteriores/, "escapular"],
  [/equilibrio a una pierna|postura de golf a una pierna/, "equilibrio"],
  // Piernas
  [/peso muerto|buenos dias|tiron entre piernas|good morning|hiperextension/, "bisagra"],
  [/hip thrust|puente|patada de gluteo/, "gluteo"],
  [/abduccion|almejas|monster|caminata lateral/, "abductores"],
  [/aduccion/, "aductores"],
  [/camilla|nordico|curl femoral|isquiotibiales/, "isquios"],
  [/gemelo|pantorrilla/, "gemelos"],
  [/sentadilla|prensa|estocada|zancada|bulgara|step.?up|subida al cajon|bajada al cajon|extension de cuadriceps|sillon de cuadriceps|hack/, "rodilla"],
  // Tren superior
  [/triceps|fondos en banco|press frances|patada de triceps/, "triceps"],
  [/aperturas|cruce en polea|pec ?deck|contractor/, "pecho_aislado"],
  [/press militar|press de hombros|flexiones de hombros|landmine|press arnold/, "empuje_v"],
  [/press|flexiones|fondos/, "empuje_h"],
  [/vuelos|elevacion frontal|elevaciones? laterales?/, "hombro_aislado"],
  [/dominada|polea al pecho|jalon|pullover|pull.?down/, "traccion_v"],
  [/remo/, "traccion_h"],
  [/curl/, "biceps"],
  [/antebrazo|muneca|pronacion|desviacion radial/, "antebrazo"],
];

/** Si el nombre no alcanza: primer grupo muscular reconocible según la categoría. */
const MUSCLE_FALLBACK: Record<string, Pattern> = {
  cuadriceps: "rodilla",
  isquiotibiales: "bisagra",
  gluteos: "gluteo",
  aductores: "aductores",
  pantorrillas: "gemelos",
  pectorales: "empuje_h",
  hombros: "empuje_v",
  "manguito rotador": "escapular",
  dorsales: "traccion_v",
  "espalda alta": "traccion_h",
  biceps: "biceps",
  triceps: "triceps",
  antebrazos: "antebrazo",
  abdominales: "abdominales",
  core: "core_antiext",
  oblicuos: "rotacion_core",
  lumbares: "espinales",
};
const MOBILITY_FALLBACK: Record<string, Pattern> = {
  hombros: "mov_hombro",
  pectorales: "mov_hombro",
  dorsales: "mov_hombro",
  "espalda alta": "mov_toracica",
  "columna toracica": "mov_toracica",
  lumbares: "mov_toracica",
  cadera: "mov_cadera",
  gluteos: "mov_cadera",
  aductores: "mov_cadera",
  "flexores de cadera": "mov_cadera",
  cuadriceps: "mov_pierna",
  isquiotibiales: "mov_pierna",
  pantorrillas: "mov_pierna",
  tobillo: "mov_pierna",
};
const CATEGORY_FALLBACK: Record<string, Pattern> = {
  core: "core_antiext",
  movilidad: "mov_cadera",
  potencia: "salto",
  velocidad: "velocidad",
  resistencia: "cardio",
  estabilidad: "equilibrio",
  activacion: "escapular",
  fuerza: "rodilla",
};

export const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

export type PatternInput = { name: string; category: string; muscle_groups?: string[] | null };

/** Patrón por nombre; null si ninguna regla del nombre coincide. */
export function patternFromName(name: string): Pattern | null {
  const n = normalize(name);
  for (const [re, p] of NAME_RULES) if (re.test(n)) return p;
  return null;
}

const cache = new Map<string, Pattern>();

export function movementPattern(ex: PatternInput): Pattern {
  const key = `${ex.name}|${ex.category}|${(ex.muscle_groups ?? []).join(",")}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let p = patternFromName(ex.name);
  if (!p) {
    const table = ex.category === "movilidad" ? MOBILITY_FALLBACK : MUSCLE_FALLBACK;
    for (const m of ex.muscle_groups ?? []) {
      const f = table[normalize(m)];
      if (f) {
        p = f;
        break;
      }
    }
  }
  p ??= CATEGORY_FALLBACK[ex.category] ?? "rodilla";
  if (cache.size > 2000) cache.clear();
  cache.set(key, p);
  return p;
}

/**
 * Qué tan cerca está un ejercicio de otro: 0 = mismo patrón, 1 = patrón emparentado,
 * 2 = misma parte del cuerpo, null = no sirve como variante (otra parte del cuerpo).
 */
export function patternDistance(from: Pattern, to: Pattern): 0 | 1 | 2 | null {
  if (from === to) return 0;
  if (PATTERNS[from].related.includes(to)) return 1;
  if (PATTERNS[from].region === PATTERNS[to].region && PATTERNS[from].region !== "general") return 2;
  return null;
}

export type AltCandidate = PatternInput & { id: string; equipment: string[]; unilateral?: boolean | null };

const BODYWEIGHT = "solo peso corporal";

/**
 * Variantes para reemplazar `ex`, de la más parecida a la menos. Solo del mismo patrón o uno
 * emparentado; si quedan menos de 3 (o el alumno busca por nombre), también de la misma parte
 * del cuerpo. Nunca de otra. `exclude`: los que ya están en la sesión (no se repiten).
 * Dentro de cada nivel: más músculos en común, mismo lado (uni/bilateral), y primero los que no
 * usan el mismo elemento (por si el alumno no lo tiene).
 */
export function rankAlternatives<T extends AltCandidate>(ex: AltCandidate, all: T[], opts: { limit?: number; term?: string; exclude?: Iterable<string> } = {}): T[] {
  const limit = opts.limit ?? 12;
  const term = normalize(opts.term ?? "");
  const exclude = new Set(opts.exclude ?? []);
  const from = movementPattern(ex);
  const myMuscles = new Set((ex.muscle_groups ?? []).map(normalize));
  const myEquipment = new Set(ex.equipment.map(normalize).filter((e) => e !== BODYWEIGHT));
  const myWords = new Set(normalize(ex.name).split(/[^a-z]+/).filter((w) => w.length > 3));
  const scored: { e: T; tier: number; score: number }[] = [];
  for (const e of all) {
    if (e.id === ex.id || exclude.has(e.id)) continue;
    if (term && !normalize(e.name).includes(term)) continue;
    const tier = patternDistance(from, movementPattern(e));
    if (tier === null) continue;
    const muscles = (e.muscle_groups ?? []).map(normalize);
    const shared = muscles.filter((m) => myMuscles.has(m)).length;
    const firstSame = muscles[0] !== undefined && muscles[0] === normalize(ex.muscle_groups?.[0] ?? "") ? 1 : 0;
    const sameSide = Boolean(e.unilateral) === Boolean(ex.unilateral) ? 1 : 0;
    const sameEquipment = e.equipment.some((x) => myEquipment.has(normalize(x))) ? 1 : 0;
    const sameCategory = e.category === ex.category ? 1 : 0;
    const words = normalize(e.name).split(/[^a-z]+/).filter((w) => myWords.has(w)).length;
    const score = shared * 3 + firstSame * 3 + sameCategory * 2 + sameSide + Math.min(words, 2) - sameEquipment * 2;
    scored.push({ e, tier, score });
  }
  scored.sort((a, b) => a.tier - b.tier || b.score - a.score || a.e.name.localeCompare(b.e.name));
  const close = scored.filter((s) => s.tier <= 1);
  // Buscando por nombre se muestra todo lo que coincide dentro de la misma parte del cuerpo.
  const pick = term || close.length < 3 ? scored : close;
  return pick.slice(0, limit).map((s) => s.e);
}
