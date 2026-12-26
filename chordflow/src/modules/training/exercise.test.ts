import { describe, expect, it } from "vitest";
import {
  HASH_PREFIX,
  LEVELS,
  decodeExercise,
  encodeExercise,
  explainMistake,
  generateExercise,
  judge,
  optionsFor,
} from "./exercise";
import { chordNotesFromDegree, KEYS, toTriad, withInversion, withSeventh } from "../theory/chord";
import { THEORY_SETS, degreesOf } from "../theory/theorySets";
import { applyVoicing, bassNote, smoothVoiceLeading } from "../theory/voicings";
import { noteToMidi } from "../recommendation/heuristics";

const link = (value: unknown) => HASH_PREFIX + btoa(JSON.stringify(value));

describe("generateExercise", () => {
  it.each(LEVELS.map((_, i) => i))("nivel %i: usa todos sus grados, sólo esos, y sin repetir seguidos", (level) => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const degrees = generateExercise(level).blocks.map((b) => b.degree);
      expect(degrees).toHaveLength(4);
      degrees.forEach((d, j) => {
        seen.add(d);
        if (j > 0) expect(toTriad(d)).not.toBe(toTriad(degrees[j - 1]));
      });
    }
    expect([...seen].sort()).toEqual([...LEVELS[level].degrees].sort());
  });
});

describe("judge", () => {
  it("distingue acierto, misma función y error", () => {
    expect(judge("ii", "ii")).toBe("ok");
    expect(judge("IV", "ii")).toBe("function");
    expect(judge("V", "ii")).toBe("wrong");
  });

  it("distingue inversiones y séptimas del mismo grado", () => {
    expect(judge("I^1", "I")).toBe("function");
    expect(judge("V", "V7")).toBe("function");
    expect(judge("bIII", "i", "minor")).toBe("function");
    expect(explainMistake("C", "I^1", "I")).toContain("Tienen las mismas notas");
  });

  it("acepta V/IV por I, que suenan igual", () => {
    expect(judge("V/IV", "I")).toBe("ok");
  });
});

describe("explainMistake", () => {
  it("compara función, notas en común y bajo", () => {
    const text = explainMistake("C", "IV", "ii");
    expect(text).toContain("Pusiste IV y era ii");
    expect(text).toContain("Los dos cumplen función de subdominante");
    expect(text).toContain("Comparten 2 notas");
    expect(text).toContain("el de ii suena 9 semitonos más agudo");
  });

  it("si el bajo es el mismo, señala el tipo de acorde", () => {
    expect(explainMistake("C", "IV", "iv")).toContain("IV es F (mayor) y iv es Fm (menor)");
  });
});

describe("enlace", () => {
  it("ida y vuelta, con grados no diatónicos y vii°", () => {
    const exercise = {
      key: "Eb" as const,
      scale: "major" as const,
      bpm: 96,
      blocks: (["I", "V/ii", "vii°"] as const).map((degree, i) => ({
        id: `s${i}`,
        degree,
        durationBeats: i + 1,
      })),
    };
    expect(decodeExercise(encodeExercise(exercise))).toEqual(exercise);
    expect(optionsFor(exercise)).toEqual(THEORY_SETS.major.flatMap(degreesOf));
  });

  it("abre los enlaces anteriores al modo menor", () => {
    expect(decodeExercise(link(["C", 80, [["V/ii", 4]]]))).toMatchObject({ scale: "major" });
  });

  it("ofrece las formas que usa la respuesta, y siempre la respuesta", () => {
    const decoded = decodeExercise(link(["C", 80, [["i7", 4], ["V7^1", 4], ["bII", 4]], "minor"]))!;
    const options = optionsFor(decoded);
    expect(options).toEqual(expect.arrayContaining(["i", "iv7", "V7^1", "vii°7", "bII"]));
    expect(options).not.toContain("V7^2");
  });

  it.each([
    ["modo", link(["C", 80, [["I", 4]], "dorio"])],
    ["sin prefijo", "#otra-cosa"],
    ["base64 roto", HASH_PREFIX + "%%%"],
    ["tonalidad", link(["H", 80, [["I", 4]]])],
    ["bpm", link(["C", "80", [["I", 4]]])],
    ["grado", link(["C", 80, [["X", 4]]])],
    ["duración", link(["C", 80, [["I", 0]]])],
    ["vacío", link(["C", 80, []])],
    ["demasiados acordes", link(["C", 80, Array(17).fill(["I", 4])])],
  ])("rechaza un enlace inválido: %s", (_, hash) => {
    expect(decodeExercise(hash)).toBeNull();
  });
});

describe("bassNote", () => {
  it("toca la nota de la inversión, siempre por debajo de las demás voces", () => {
    for (const scale of ["major", "minor"] as const) {
      const triads = THEORY_SETS[scale].flatMap(degreesOf);
      const chords = [...triads, ...triads.map((d) => withSeventh(d, scale))];
      for (const key of KEYS[scale]) {
        let voicing: string[] = [];
        // Recorre todos los pares para cubrir la deriva del voice leading
        for (const a of chords) {
          for (const b of chords) {
            for (const degree of [a, b]) {
              const raw = chordNotesFromDegree(key, degree);
              voicing = voicing.length ? smoothVoiceLeading(voicing, raw) : applyVoicing(raw, "drop2");
              const lowest = Math.min(...voicing.map(noteToMidi));
              raw.forEach((note, n) => {
                const bass = noteToMidi(bassNote(key, withInversion(degree, n)!)!);
                if (bass % 12 !== noteToMidi(note) % 12 || bass > lowest) {
                  throw new Error(`${key} ${degree} inversión ${n}: bajo ${bass}, voces ${voicing}`);
                }
              });
            }
          }
        }
      }
    }
  });
});
