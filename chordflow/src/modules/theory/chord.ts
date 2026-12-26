// --------------------------------------------------
// Módulo: motor de acordes
// --------------------------------------------------
// Un acorde se escribe como grado romano y de ese texto se deduce todo lo
// demás: notas, bajo, nombre y grafía. La escritura es
//
//   [b|#] numeral [tipo] [^inversión] [/destino]
//
//   V7/ii   dominante secundario con séptima
//   viiø7   semidisminuido
//   I^1     tónica en primera inversión (se muestra I⁶)
//
// Los grados se miden siempre desde la escala mayor de la tónica, también en
// modo menor: la tercera de Do menor es bIII. Así un mismo texto suena igual
// en los dos modos.
// --------------------------------------------------

export type TonalKey =
  | "C" | "C#" | "Db" | "D" | "D#" | "Eb" | "E" | "F"
  | "F#" | "Gb" | "G" | "G#" | "Ab" | "A" | "A#" | "Bb" | "B";

/** Todas las grafías de tonalidad que acepta el motor. */
export const TONAL_KEYS: readonly TonalKey[] = [
  "C", "C#", "Db", "D", "D#", "Eb", "E", "F",
  "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B",
];

/** Modo de la tonalidad. */
export type Scale = "major" | "minor";

/**
 * Las 12 tonalidades de cada modo con su grafía habitual (la que usa menos
 * alteraciones en la armadura). Ambas listas recorren las mismas alturas.
 */
export const MAJOR_KEYS = [
  "C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B",
] as const satisfies readonly TonalKey[];

export const MINOR_KEYS = [
  "C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B",
] as const satisfies readonly TonalKey[];

export const KEYS: Record<Scale, readonly TonalKey[]> = {
  major: MAJOR_KEYS,
  minor: MINOR_KEYS,
};

export function isTonalKey(k: unknown): k is TonalKey {
  return TONAL_KEYS.includes(k as TonalKey);
}

/** Grado romano. Es texto libre: isDegree dice si el motor lo entiende. */
export type RomanDegree = string;

// --------------------------------------------------
// Lectura del grado
// --------------------------------------------------

const NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII"];
const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];

type Quality = { intervals: number[]; name: string };

/** Tipos de acorde para numerales en mayúscula (tercera mayor). */
const UPPER: Record<string, Quality> = {
  "": { intervals: [0, 4, 7], name: "" },
  "7": { intervals: [0, 4, 7, 10], name: "7" },
  maj7: { intervals: [0, 4, 7, 11], name: "maj7" },
  "+": { intervals: [0, 4, 8], name: "+" },
};

/** Tipos de acorde para numerales en minúscula (tercera menor). */
const LOWER: Record<string, Quality> = {
  "": { intervals: [0, 3, 7], name: "m" },
  "7": { intervals: [0, 3, 7, 10], name: "m7" },
  maj7: { intervals: [0, 3, 7, 11], name: "m(maj7)" },
  "°": { intervals: [0, 3, 6], name: "°" },
  "°7": { intervals: [0, 3, 6, 9], name: "°7" },
  "ø7": { intervals: [0, 3, 6, 10], name: "m7(b5)" },
};

type ParsedDegree = Quality & {
  /** Alteración y numeral, sin tipo: "bVI", "ii" */
  numeral: string;
  suffix: string;
  inversion: number;
  /** Grado al que se aplica un dominante secundario, o "" */
  target: string;
  /** Semitonos desde la tónica hasta la fundamental */
  semitones: number;
  /** Letras desde la tónica hasta la fundamental, para la grafía */
  step: number;
};

const DEGREE = /^([b#]?)([IV]+|[iv]+)(maj7|°7|ø7|°|\+|7)?(?:\^([123]))?(?:\/([^/]+))?$/;

function parseDegree(degree: unknown): ParsedDegree | null {
  const m = typeof degree === "string" ? degree.match(DEGREE) : null;
  if (!m) return null;

  const [, accidental, numeral, suffix = "", inversion = "0", target = ""] = m;
  const index = NUMERALS.indexOf(numeral.toUpperCase());
  const isUpper = numeral === numeral.toUpperCase();
  const quality = (isUpper ? UPPER : LOWER)[suffix];
  if (index === -1 || !quality || Number(inversion) >= quality.intervals.length) return null;

  const base = target ? parseDegree(target) : { semitones: 0, step: 0 };
  if (!base) return null;

  const shift = accidental === "b" ? -1 : accidental === "#" ? 1 : 0;
  return {
    ...quality,
    numeral: accidental + numeral,
    suffix,
    inversion: Number(inversion),
    target,
    semitones: (MAJOR_SCALE[index] + shift + base.semitones + 12) % 12,
    step: (index + base.step) % 7,
  };
}

export function isDegree(degree: unknown): degree is RomanDegree {
  return parseDegree(degree) !== null;
}

// --------------------------------------------------
// Transformaciones del grado
// --------------------------------------------------

function build(numeral: string, suffix: string, inversion: number, target: string): RomanDegree {
  return numeral + suffix + (inversion ? `^${inversion}` : "") + (target ? `/${target}` : "");
}

/** Tríada en posición fundamental: V7^1/ii → V/ii, viiø7 → vii°. */
export function toTriad(degree: RomanDegree): RomanDegree {
  const p = parseDegree(degree);
  if (!p) return degree;
  const suffix = /[°ø]/.test(p.suffix) ? "°" : p.suffix === "+" ? "+" : "";
  return build(p.numeral, suffix, 0, p.target);
}

export function isSeventh(degree: RomanDegree): boolean {
  return parseDegree(degree)?.intervals.length === 4;
}

/** Agrega la séptima que le corresponde al grado en su modo. */
export function withSeventh(degree: RomanDegree, scale: Scale = "major"): RomanDegree {
  const p = parseDegree(degree);
  if (!p || p.intervals.length === 4 || p.suffix === "+") return degree;

  let suffix = "maj7";
  // En menor, la sensible lleva séptima disminuida; en mayor, menor
  if (p.suffix === "°") suffix = scale === "minor" && p.semitones === 11 ? "°7" : "ø7";
  else if (p.name === "m" || p.numeral === "V" || p.numeral === "bVII") suffix = "7";
  return build(p.numeral, suffix, p.inversion, p.target);
}

export function getInversion(degree: RomanDegree): number {
  return parseDegree(degree)?.inversion ?? 0;
}

/** Devuelve null si el acorde no tiene tantas notas. */
export function withInversion(degree: RomanDegree, inversion: number): RomanDegree | null {
  const p = parseDegree(degree);
  if (!p || inversion >= p.intervals.length) return null;
  return build(p.numeral, p.suffix, inversion, p.target);
}

const TRIAD_FIGURES = ["", "⁶", "⁶₄"];
const SEVENTH_FIGURES = ["7", "⁶₅", "⁴₃", "⁴₂"];

/** Grado para mostrar, con la inversión en cifrado clásico: V7^1/ii → V⁶₅/ii. */
export function formatDegree(degree: RomanDegree): string {
  const p = parseDegree(degree);
  if (!p) return degree;
  const figure = (p.intervals.length === 4 ? SEVENTH_FIGURES : TRIAD_FIGURES)[p.inversion];
  return build(p.numeral, p.suffix.replace("7", "") + figure, 0, p.target);
}

// --------------------------------------------------
// Notas y nombres
// --------------------------------------------------

const KEY_TO_MIDI: Record<TonalKey, number> = {
  C: 60,  "C#": 61, Db: 61,
  D: 62,  "D#": 63, Eb: 63,
  E: 64,
  F: 65,  "F#": 66, Gb: 66,
  G: 67,  "G#": 68, Ab: 68,
  A: 69,  "A#": 70, Bb: 70,
  B: 71,
};

function keyToMidiRoot(key: string): number {
  return KEY_TO_MIDI[key as TonalKey] ?? 60; // Una tonalidad desconocida se trata como C
}

/**
 * Notas MIDI del acorde desde la fundamental hacia arriba. La inversión no
 * cambia el orden: sólo decide el bajo (ver bassNote en voicings.ts).
 * Un grado que no se entiende devuelve una lista vacía.
 */
export function romanToMidi(key: string, degree: RomanDegree): number[] {
  const p = parseDegree(degree);
  if (!p) return [];
  const root = keyToMidiRoot(key) + p.semitones;
  return p.intervals.map((i) => root + i);
}

/**
 * Convierte un número MIDI a nombre de nota, por ejemplo: 60 → "C4", 61 → "C#4".
 */
export function midiToNoteName(midi: number): string {
  const names = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return `${names[pc]}${octave}`;
}

/** Igual que romanToMidi, con los nombres que acepta Tone.Sampler. */
export function chordNotesFromDegree(key: string, degree: RomanDegree): string[] {
  return romanToMidi(key, degree).map(midiToNoteName);
}

const LETTERS = ["C", "D", "E", "F", "G", "A", "B"];
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];

/** Escribe una altura con la letra que le toca (ej.: Eb + 3 letras → Ab). */
function spell(key: string, step: number, semitones: number): string {
  const tonic = isTonalKey(key) ? key : "C";
  const letter = (LETTERS.indexOf(tonic[0]) + step) % 7;

  let diff = (keyToMidiRoot(tonic) + semitones - LETTER_PC[letter]) % 12;
  if (diff > 6) diff -= 12;

  return LETTERS[letter] + (diff > 0 ? "#".repeat(diff) : "b".repeat(-diff));
}

/**
 * Nombre del acorde en cifrado americano, con la fundamental escrita según la
 * tonalidad: F + IV → Bb, C + ii7 → Dm7, C + I^1 → C/E.
 */
export function degreeToChordName(key: string, degree: RomanDegree): string {
  const p = parseDegree(degree);
  if (!p) return degree;

  const name = spell(key, p.step, p.semitones) + p.name;
  if (!p.inversion) return name;
  // Las notas del acorde se apilan por terceras: cada una avanza dos letras
  return `${name}/${spell(key, p.step + 2 * p.inversion, p.semitones + p.intervals[p.inversion])}`;
}
