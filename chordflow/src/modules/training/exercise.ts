// --------------------------------------------------
// Módulo: ejercicios de reconocimiento de progresiones
// --------------------------------------------------
// Lógica pura del modo Entrenar: genera progresiones, compara la respuesta,
// explica cada error y convierte una progresión en un enlace compartible.
// --------------------------------------------------

import type { ChordBlock } from "../progression/types";
import { getBlendedMarkovRow } from "../recommendation/markov";
import { countCommonPitchClasses, noteToMidi } from "../recommendation/heuristics";
import { functionalRoleMajor } from "../theory/functions";
import { chordNotesFromDegree } from "../theory/roman";
import {
  MAJOR_KEYS,
  ROMAN_DEGREES,
  isRomanDegree,
  isTonalKey,
  type RomanDegree,
  type TonalKey,
} from "../theory/roman2";
import { rootBass } from "../theory/voicings";

export type Exercise = {
  key: TonalKey;
  bpm: number;
  blocks: ChordBlock[];
};

const DIATONIC: RomanDegree[] = ["I", "ii", "iii", "IV", "V", "vi", "vii°"];

export const LEVELS: { label: string; degrees: RomanDegree[] }[] = [
  { label: "1 · I, IV y V", degrees: ["I", "IV", "V"] },
  { label: "2 · se suman ii y vi", degrees: ["I", "ii", "IV", "V", "vi"] },
  { label: "3 · todos los diatónicos", degrees: DIATONIC },
];

const EXERCISE_LENGTH = 4;
const EXERCISE_BPM = 80;
export const MAX_SHARED_BLOCKS = 16;

function toBlocks(chords: { degree: RomanDegree; durationBeats: number }[]): ChordBlock[] {
  return chords.map((c, i) => ({ id: `s${i}`, ...c }));
}

/** Arma una progresión al azar siguiendo los pesos del motor de recomendación. */
export function generateExercise(level: number, rng: () => number = Math.random): Exercise {
  const { degrees } = LEVELS[level];
  const sequence: RomanDegree[] = [
    // En el primer nivel se parte de la tónica para tener una referencia firme
    level === 0 ? "I" : degrees[Math.floor(rng() * degrees.length)],
  ];

  while (sequence.length < EXERCISE_LENGTH) {
    const current = sequence[sequence.length - 1];
    // Mezcla de estilos: la matriz Pop sola casi nunca llega a iii
    const row = getBlendedMarkovRow("Pop", current, 0.5);
    const options = degrees.filter((d) => d !== current && row[d] > 0);
    let pick = rng() * options.reduce((sum, d) => sum + row[d], 0);
    const next = options.find((d) => (pick -= row[d]) < 0);
    sequence.push(next ?? options[options.length - 1]);
  }

  return {
    key: MAJOR_KEYS[Math.floor(rng() * MAJOR_KEYS.length)],
    bpm: EXERCISE_BPM,
    blocks: toBlocks(sequence.map((degree) => ({ degree, durationBeats: 4 }))),
  };
}

/** Acordes entre los que elige quien responde un ejercicio compartido. */
export function optionsFor(exercise: Exercise): readonly RomanDegree[] {
  return exercise.blocks.every((b) => DIATONIC.includes(b.degree)) ? DIATONIC : ROMAN_DEGREES;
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

export function judge(given: RomanDegree, expected: RomanDegree): Verdict {
  // I y V/IV son la misma triada: de oído no se pueden distinguir
  if (sharedNotes("C", given, expected) === 3) return "ok";
  return functionalRoleMajor(given) === functionalRoleMajor(expected) ? "function" : "wrong";
}

function quality(key: string, degree: string): string {
  const [root, third, fifth] = chordNotesFromDegree(key, degree).map(noteToMidi);
  if (fifth - root === 6) return "disminuido";
  return third - root === 4 ? "mayor" : "menor";
}

/** Explica qué se escuchó bien y en qué fijarse para distinguir los dos acordes. */
export function explainMistake(key: string, given: RomanDegree, expected: RomanDegree): string {
  const givenRole = functionalRoleMajor(given);
  const expectedRole = functionalRoleMajor(expected);
  const parts = [`Pusiste ${given} y era ${expected}.`];

  parts.push(
    givenRole === expectedRole
      ? `Los dos cumplen función de ${ROLE_NAME[expectedRole]}: ahí acertaste.`
      : `${given} es ${ROLE_NAME[givenRole]} y ${expected} es ${ROLE_NAME[expectedRole]}.`
  );

  const common = sharedNotes(key, given, expected);
  if (common > 0) {
    parts.push(`Comparten ${common} ${common === 1 ? "nota" : "notas"}, por eso se parecen.`);
  }

  const bass = (degree: string) => noteToMidi(rootBass(chordNotesFromDegree(key, degree)));
  const diff = bass(expected) - bass(given);
  if (diff === 0) {
    parts.push(
      `El bajo es el mismo; cambia el tipo de acorde: ${given} es ${quality(key, given)} ` +
        `y ${expected} es ${quality(key, expected)}.`
    );
  } else {
    const n = Math.abs(diff);
    parts.push(
      `Escuchá el bajo: el de ${expected} suena ${n} ${n === 1 ? "semitono" : "semitonos"} ` +
        `más ${diff > 0 ? "agudo" : "grave"} que el de ${given}.`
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

export function encodeExercise({ key, bpm, blocks }: Omit<Exercise, "key"> & { key: string }): string {
  const json = JSON.stringify([key, bpm, blocks.map((b) => [b.degree, b.durationBeats])]);
  return HASH_PREFIX + btoa(json).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Devuelve null si el hash no contiene un ejercicio válido. */
export function decodeExercise(hash: string): Exercise | null {
  if (!hash.startsWith(HASH_PREFIX)) return null;
  try {
    const base64 = hash.slice(HASH_PREFIX.length).replace(/-/g, "+").replace(/_/g, "/");
    const [key, bpm, chords] = JSON.parse(atob(base64));
    if (!isTonalKey(key) || typeof bpm !== "number" || !(bpm >= 40 && bpm <= 240)) return null;
    if (!Array.isArray(chords) || !chords.length || chords.length > MAX_SHARED_BLOCKS) return null;

    const parsed = chords.map(([degree, durationBeats]) => ({ degree, durationBeats }));
    const valid = parsed.every(
      (c) =>
        isRomanDegree(c.degree) &&
        Number.isInteger(c.durationBeats) &&
        c.durationBeats >= 1 &&
        c.durationBeats <= 4
    );
    return valid ? { key, bpm, blocks: toBlocks(parsed) } : null;
  } catch {
    return null;
  }
}
