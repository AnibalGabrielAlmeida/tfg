import { beforeEach, describe, expect, it, vi } from "vitest";
import { exportLibraryToJSON, importLibraryFromJSON } from "./exporter";
import { listPresets, saveNewPreset } from "./library";

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    clear: () => data.clear(),
  });
});

const preset = {
  title: "Prueba",
  bpm: 90,
  key: "D",
  style: "Pop",
  progression: [{ id: "b1", degree: "I" as const, durationBeats: 4 }],
};

describe("exportar e importar la biblioteca", () => {
  it("recupera los presets en un navegador vacío", () => {
    saveNewPreset(preset);
    const json = exportLibraryToJSON();
    localStorage.clear();

    importLibraryFromJSON(json);
    expect(listPresets()).toMatchObject([preset]);
  });

  it("reimportar no duplica", () => {
    saveNewPreset(preset);
    importLibraryFromJSON(exportLibraryToJSON());
    expect(listPresets()).toHaveLength(1);
  });
});
