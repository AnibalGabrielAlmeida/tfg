// --------------------------------------------------
// Módulo: función tonal de cada grado
// --------------------------------------------------
// Clasifica un grado como Tónica (T), Subdominante (S) o Dominante (D). La
// usan los colores del editor, las explicaciones y el motor de sugerencias.
// Es una heurística: mira el numeral y el modo, no el contexto.
// --------------------------------------------------

import type { Scale } from "./chord";

export type FunctionalRole = "T" | "S" | "D";

const TONIC: Record<Scale, string[]> = {
  major: ["I", "iii", "vi"],
  minor: ["i", "I", "bIII"],
};

export function functionalRole(degree: string, scale: Scale = "major"): FunctionalRole {
  const base = degree.trim();
  if (base.includes("/")) return "D"; // dominantes secundarios

  const numeral = base.match(/^[b#]?(?:[IV]+|[iv]+)/)?.[0] ?? "";
  if (["V", "v", "vii"].includes(numeral)) return "D";
  if (base.startsWith("bII7")) return "D"; // sustituto tritonal
  if (TONIC[scale].includes(numeral)) return "T";

  // Predominantes y prestados. También lo desconocido: es más estable que
  // suponer tónica.
  return "S";
}
