// --------------------------------------------------
// Módulo: ejercicios de reconocimiento de progresiones
// --------------------------------------------------
// Lógica pura del modo Entrenar: genera progresiones, compara la respuesta,
// explica cada error y convierte una progresión en un enlace compartible.
// --------------------------------------------------

import type { ChordBlock } from "../progression/types";
import { getBlendedMarkovRow } from "../recommendation/markov";
import { countCommonPitchClasses, noteToMidi } from "../recommendation/heuristics";
import { functionalRole } from "../theory/functions";
import {
  KEYS,
  chordNotesFromDegree,
  degreeToChordName,
  formatDegree,
  getInversion,
  isDegree,
  isSeventh,
  isTonalKey,
  toTriad,
  withInversion,
  withSeventh,
  type RomanDegree,
  type Scale,
  type TonalKey,
} from "../theory/chord";
import { THEORY_SETS, degreesOf } from "../theory/theorySets";
import { bassNote } from "../theory/voicings";

export type Exercise = {
  key: TonalKey;
  scale: Scale;
  bpm: number;
  blocks: ChordBlock[];
};

export const LEVELS: { label: string; scale: Scale; degrees: RomanDegree[] }[] = [
  { label: "1 · I, IV y V", scale: "major", degrees: ["I", "IV", "V"] },
  { label: "2 · se suman ii y vi", scale: "major", degrees: ["I", "ii", "IV", "V", "vi"] },
  {
    label: "3 · todos los diatónicos",
    scale: "major",
    degrees: ["I", "ii", "iii", "IV", "V", "vi", "vii°"],
  },
  {
    label: "4 · modo menor",
    scale: "minor",
    degrees: ["i", "ii°", "bIII", "iv", "V", "bVI", "bVII"],
  },
  {
    label: "5 · inversiones",
    scale: "major",
    degrees: ["I", "I^1", "ii^1", "IV", "IV^1", "V", "V^1", "vi"],
  },
  {
    label: "6 · séptimas",
    scale: "major",
    degrees: ["Imaj7", "ii7", "iii7", "IVmaj7", "V7", "vi7", "viiø7"],
  },
];

/** Cadencia que fija la tonalidad en el oído antes de un ejercicio. */
export const CADENCE: Record<Scale, RomanDegree[]> = {
  major: ["I", "IV", "V", "I"],
  minor: ["i", "iv", "V", "i"],
};

const EXERCISE_LENGTH = 4;
const EXERCISE_BPM = 80;
export const MAX_SHARED_BLOCKS = 16;

function toBlocks(chords: { degree: RomanDegree; durationBeats: number }[]): ChordBlock[] {
  return chords.map((c, i) => ({ id: `s${i}`, ...c }));
}

/** Arma una progresión al azar siguiendo los pesos del motor de recomendación. */
export function generateExercise(level: number, rng: () => number = Math.random): Exercise {
  const { degrees, scale } = LEVELS[level];
  const sequence: RomanDegree[] = [
    // En el primer nivel se parte de la tónica para tener una referencia firme
    level === 0 ? "I" : degrees[Math.floor(rng() * degrees.length)],
  ];

  while (sequence.length < EXERCISE_LENGTH) {
    const current = sequence[sequence.length - 1];
    // Mezcla de estilos: la matriz Pop sola casi nunca llega a iii
    const row = getBlendedMarkovRow("Pop", toTriad(current), 0.5, scale);
    const weight = (d: RomanDegree) =>
      toTriad(d) === toTriad(current) ? 0 : row[toTriad(d)] ?? 0;
    const options = degrees.filter((d) => weight(d) > 0);
    let pick = rng() * options.reduce((sum, d) => sum + weight(d), 0);
    const next = options.find((d) => (pick -= weight(d)) < 0);
    sequence.push(next ?? options[options.length - 1]);
  }

  return {
    key: KEYS[scale][Math.floor(rng() * KEYS[scale].length)],
    scale,
    bpm: EXERCISE_BPM,
    blocks: toBlocks(sequence.map((degree) => ({ degree, durationBeats: 4 }))),
  };
}

/**
 * Acordes entre los que elige quien responde un ejercicio compartido: los de
 * la tonalidad, o el banco completo si la respuesta se sale de ella, en las
 * formas (tríada, séptima, inversión) que aparecen en la respuesta.
 */
export function optionsFor({ scale, blocks }: Exercise): RomanDegree[] {
  const answers = blocks.map((b) => b.degree);
  const sets = THEORY_SETS[scale];
  const diatonic = degreesOf(sets[0]);
  const pool = answers.every((d) => diatonic.includes(toTriad(d)))
    ? diatonic
    : sets.flatMap(degreesOf);

  const forms = [
    ...(answers.some((d) => !isSeventh(d)) ? pool : []),
    ...(answers.some(isSeventh) ? pool.map((d) => withSeventh(d, scale)) : []),
  ];
  const inversions = [...new Set([0, ...answers.map(getInversion)])].sort();
  const options = forms.flatMap((d) =>
    inversions.map((n) => withInversion(d, n)).filter((o) => o !== null)
  );
  // La respuesta siempre tiene que poder elegirse, aunque no esté en el banco
  return [...new Set([...options, ...answers])];
}

// --------------------------------------------------
// Corrección
// --------------------------------------------------

/** "function": acorde equivocado, pero de la misma función tonal. */
export type Verdict = "ok" | "function" | "wrong";

const ROLE_NAME = {
  T: "tónica (reposo)",
  S: "subdominante (preparación)",
  D: "dominante (tensión)",
} as const;

function sharedNotes(key: string, a: string, b: string): number {
  return countCommonPitchClasses(chordNotesFromDegree(key, a), chordNotesFromDegree(key, b));
}

function sameNotes(key: string, a: string, b: string): boolean {
  const size = chordNotesFromDegree(key, a).length;
  return size === chordNotesFromDegree(key, b).length && sharedNotes(key, a, b) === size;
}

export function judge(
  given: RomanDegree,
  expected: RomanDegree,
  scale: Scale = "major"
): Verdict {
  // I y V/IV suenan igual: de oído no se pueden distinguir
  if (sameNotes("C", given, expected) && bassNote("C", given) === bassNote("C", expected)) {
    return "ok";
  }
  return functionalRole(given, scale) === functionalRole(expected, scale) ? "function" : "wrong";
}

const QUALITY_NAME: Record<string, string> = {
  "4,7": "mayor",
  "3,7": "menor",
  "3,6": "disminuido",
  "4,8": "aumentado",
  "4,7,10": "de dominante",
  "4,7,11": "mayor con séptima mayor",
  "3,7,10": "menor con séptima",
  "3,7,11": "menor con séptima mayor",
  "3,6,10": "semidisminuido",
  "3,6,9": "disminuido con séptima",
};

/** Por ejemplo: "IV es F (mayor)". */
function describe(key: string, degree: string): string {
  const [root, ...rest] = chordNotesFromDegree(key, degree).map(noteToMidi);
  const quality = QUALITY_NAME[rest.map((n) => n - root).join()];
  return `${formatDegree(degree)} es ${degreeToChordName(key, degree)} (${quality})`;
}

/** Explica qué se escuchó bien y en qué fijarse para distinguir los dos acordes. */
export function explainMistake(
  key: string,
  given: RomanDegree,
  expected: RomanDegree,
  scale: Scale = "major"
): string {
  const givenRole = functionalRole(given, scale);
  const expectedRole = functionalRole(expected, scale);
  const [givenName, expectedName] = [given, expected].map(formatDegree);
  const parts = [`Pusiste ${givenName} y era ${expectedName}.`];

  parts.push(
    givenRole === expectedRole
      ? `Los dos cumplen función de ${ROLE_NAME[expectedRole]}: ahí acertaste.`
      : `${givenName} es ${ROLE_NAME[givenRole]} y ${expectedName} es ${ROLE_NAME[expectedRole]}.`
  );

  const common = sharedNotes(key, given, expected);
  if (sameNotes(key, given, expected)) {
    parts.push("Tienen las mismas notas; cambia cuál está en el bajo.");
  } else if (common > 0) {
    parts.push(`Comparten ${common} ${common === 1 ? "nota" : "notas"}, por eso se parecen.`);
  }

  const bass = (degree: string) => noteToMidi(bassNote(key, degree)!);
  const diff = bass(expected) - bass(given);
  if (diff === 0) {
    parts.push(
      `El bajo es el mismo, pero el acorde cambia: ` +
        `${describe(key, given)} y ${describe(key, expected)}.`
    );
  } else {
    const n = Math.abs(diff);
    parts.push(
      `Escuchá el bajo: el de ${expectedName} suena ${n} ${n === 1 ? "semitono" : "semitonos"} ` +
        `más ${diff > 0 ? "agudo" : "grave"} que el de ${givenName}.`
    );
  }

  return parts.join(" ");
}

// --------------------------------------------------
// Enlace compartible
// --------------------------------------------------
// shortcut: la respuesta viaja en la URL, codificada pero no cifrada. Sirve
// para practicar; para evaluar hay que guardar el ejercicio en el backend.

export const HASH_PREFIX = "#ejercicio=";

export function encodeExercise({ key, scale, bpm, blocks }: Exercise): string {
  const chords = blocks.map((b) => [b.degree, b.durationBeats]);
  const json = JSON.stringify([key, bpm, chords, scale]);
  return HASH_PREFIX + btoa(json).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Devuelve null si el hash no contiene un ejercicio válido. */
export function decodeExercise(hash: string): Exercise | null {
  if (!hash.startsWith(HASH_PREFIX)) return null;
  try {
    const base64 = hash.slice(HASH_PREFIX.length).replace(/-/g, "+").replace(/_/g, "/");
    // Los enlaces anteriores al modo menor no traen el cuarto campo
    const [key, bpm, chords, scale = "major"] = JSON.parse(atob(base64));
    if (!isTonalKey(key) || typeof bpm !== "number" || !(bpm >= 40 && bpm <= 240)) return null;
    if (scale !== "major" && scale !== "minor") return null;
    if (!Array.isArray(chords) || !chords.length || chords.length > MAX_SHARED_BLOCKS) return null;

    const parsed = chords.map(([degree, durationBeats]) => ({ degree, durationBeats }));
    const valid = parsed.every(
      (c) =>
        isDegree(c.degree) &&
        Number.isInteger(c.durationBeats) &&
        c.durationBeats >= 1 &&
        c.durationBeats <= 4
    );
    return valid ? { key, scale, bpm, blocks: toBlocks(parsed) } : null;
  } catch {
    return null;
  }
}
