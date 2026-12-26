// --------------------------------------------------
// Plataforma Web Interactiva Para La Creación y Exploración De Progresiones Armónicas
// Tests: functions — Clasificación funcional T/S/D
// --------------------------------------------------
// functionalRole alimenta tres cosas a la vez: la etiqueta T/S/D
// que se ve en cada bloque de la progresión, las explicaciones del panel
// de sugerencias y el fallback por rol del motor Markov. Un error acá se
// propaga a los tres lugares, así que conviene fijarlo con detalle.
// --------------------------------------------------

import { describe, it, expect } from "vitest";
import { functionalRole } from "./functions";

describe("functionalRole — función de dominante", () => {
  it("clasifica V, vii° y sus variantes como D", () => {
    expect(functionalRole("V")).toBe("D");
    expect(functionalRole("V7")).toBe("D");
    expect(functionalRole("vii°")).toBe("D");
  });

  it("clasifica todos los dominantes secundarios como D", () => {
    expect(functionalRole("V/ii")).toBe("D");
    expect(functionalRole("V/iii")).toBe("D");
    expect(functionalRole("V/IV")).toBe("D");
    expect(functionalRole("V/V")).toBe("D");
    expect(functionalRole("V/vi")).toBe("D");
    expect(functionalRole("V7/V")).toBe("D");
  });
});

describe("functionalRole — función de subdominante", () => {
  it("clasifica los predominantes diatónicos como S", () => {
    expect(functionalRole("ii")).toBe("S");
    expect(functionalRole("IV")).toBe("S");
  });

  it("clasifica los prestados de la paralela menor como S", () => {
    expect(functionalRole("iv")).toBe("S");
    expect(functionalRole("bVI")).toBe("S");
    expect(functionalRole("bVII")).toBe("S");
    expect(functionalRole("bIII")).toBe("S");
  });
});

describe("functionalRole — función de tónica", () => {
  it("clasifica I y sus variantes como T", () => {
    expect(functionalRole("I")).toBe("T");
    expect(functionalRole("Imaj7")).toBe("T");
    expect(functionalRole("I6")).toBe("T");
  });

  it("clasifica vi como T", () => {
    expect(functionalRole("vi")).toBe("T");
  });

  // El mediante comparte dos notas con I (E-G-B contra C-E-G), así que su
  // función es de tónica. Empieza por "ii", de modo que es el caso donde
  // más fácil se cuela en la rama de subdominante.
  it("clasifica iii como T y no como S", () => {
    expect(functionalRole("iii")).toBe("T");
    expect(functionalRole("iii7")).toBe("T");
  });
});

describe("functionalRole — casos no estándar", () => {
  it("mantiene ii y sus variantes en S pese al prefijo compartido con iii", () => {
    expect(functionalRole("ii7")).toBe("S");
    expect(functionalRole("iiø")).toBe("S");
  });

  it("ignora los espacios sobrantes", () => {
    expect(functionalRole("  V  ")).toBe("D");
    expect(functionalRole(" iii ")).toBe("T");
  });

  it("cae en S ante un grado desconocido, no en T", () => {
    // Fallback deliberado: clasificar como subdominante mantiene un
    // comportamiento armónico más estable que forzar tónica.
    expect(functionalRole("XYZ")).toBe("S");
    expect(functionalRole("")).toBe("S");
  });

  it("devuelve siempre una de las tres funciones", () => {
    const entradas = ["I", "ii", "iii", "IV", "V", "vi", "vii°", "bVII", "??"];

    for (const entrada of entradas) {
      expect(["T", "S", "D"]).toContain(functionalRole(entrada));
    }
  });
});
