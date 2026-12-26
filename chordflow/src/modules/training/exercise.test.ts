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
import { chordNotesFromDegree } from "../theory/roman";
import { MAJOR_KEYS, ROMAN_DEGREES } from "../theory/roman2";
import { applyVoicing, rootBass, smoothVoiceLeading } from "../theory/voicings";
import { noteToMidi } from "../recommendation/heuristics";

const link = (value: unknown) => HASH_PREFIX + btoa(JSON.stringify(value));

describe("generateExercise", () => {
  it.each([0, 1, 2])("nivel %i: usa todos sus grados, sólo esos, y sin repetir seguidos", (level) => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const degrees = generateExercise(level).blocks.map((b) => b.degree);
      expect(degrees).toHaveLength(4);
      degrees.forEach((d, j) => {
        seen.add(d);
        expect(d).not.toBe(degrees[j - 1]);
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
    expect(explainMistake("C", "IV", "iv")).toContain("IV es mayor y iv es menor");
  });
});

describe("enlace", () => {
  it("ida y vuelta, con grados no diatónicos y vii°", () => {
    const exercise = {
      key: "Eb" as const,
      bpm: 96,
      blocks: (["I", "V/ii", "vii°"] as const).map((degree, i) => ({
        id: `s${i}`,
        degree,
        durationBeats: i + 1,
      })),
    };
    expect(decodeExercise(encodeExercise(exercise))).toEqual(exercise);
    expect(optionsFor(exercise)).toEqual(ROMAN_DEGREES);
  });

  it.each([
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

describe("rootBass", () => {
  it("la fundamental queda siempre por debajo de las demás voces", () => {
    for (const key of MAJOR_KEYS) {
      let voicing: string[] = [];
      // Recorre todos los pares de grados para cubrir la deriva del voice leading
      for (const a of ROMAN_DEGREES) {
        for (const b of ROMAN_DEGREES) {
          for (const degree of [a, b]) {
            const raw = chordNotesFromDegree(key, degree);
            voicing = voicing.length ? smoothVoiceLeading(voicing, raw) : applyVoicing(raw, "drop2");
            const bass = noteToMidi(rootBass(raw));
            expect(bass % 12).toBe(noteToMidi(raw[0]) % 12);
            expect(bass).toBeLessThanOrEqual(Math.min(...voicing.map(noteToMidi)));
          }
        }
      }
    }
  });
});
