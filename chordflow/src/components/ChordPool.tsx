// --------------------------------------------------
// Plataforma Web Interactiva Para La Creación y Exploración De Progresiones Armónicas
// Componente: ChordPool
// --------------------------------------------------
// Panel que presenta un "banco" de acordes organizados por conjuntos
// teóricos (diatónicos, intercambio modal, dominantes secundarios, etc.).
// Desde aquí el usuario puede:
//
// - Explorar acordes disponibles según la tonalidad seleccionada.
// - Consultar, vía tooltip/título, una explicación resumida de cada grado.
// - Insertar grados (en notación romana) en la progresión en construcción.
//
// El componente se apoya en THEORY_SETS para definir los grupos de grados
// disponibles, y utiliza el motor teórico para traducir grados romanos
// a nombres de acordes concretos (ej.: C + bVII → Bb).
// --------------------------------------------------

import React, { useState } from "react";
import { THEORY_SETS } from "../modules/theory/theorySets";
import {
  degreeToChordName,
  formatDegree,
  withSeventh,
  type Scale,
} from "../modules/theory/chord";
import { getFullExplanation } from "../modules/recommendation/explanations";
import { functionalRole } from "../modules/theory/functions";

type ChordPoolProps = {
  /** Tonalidad actual (ej.: "C", "G", "F#") */
  keyName: string;

  /** Modo de la tonalidad: decide qué acordes ofrece el banco */
  scale: Scale;

  /** Callback para insertar un nuevo grado en la progresión activa */
  onInsert: (degree: string) => void;
};

// --------------------------------------------------
// UI principal
// --------------------------------------------------
const ChordPool: React.FC<ChordPoolProps> = ({ keyName, scale, onInsert }) => {
  const [theory, setTheory] = useState("diatonic");

  const [sevenths, setSevenths] = useState(false);

  const sets = THEORY_SETS[scale];
  // Un conjunto puede no existir en el otro modo
  const selectedSet = sets.find((s) => s.id === theory) ?? sets[0];

  return (
    <section className="panel chord-pool">
      <div className="panel-header">
        Banco de acordes — {selectedSet.label}
      </div>

      {/* Selector del conjunto teórico actual */}
      <select
        value={selectedSet.id}
        onChange={(e) => setTheory(e.target.value)}
        className="chord-pool-select"
      >
        {sets.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </select>

      <label className="chord-pool-sevenths">
        <input
          type="checkbox"
          checked={sevenths}
          onChange={(e) => setSevenths(e.target.checked)}
        />{" "}
        Con séptima
      </label>

      {/* Grupos de acordes según el conjunto teórico elegido */}
      <div className="chord-pool-groups">
        {selectedSet.groups.map((group) => (
          <div key={group.name} className="chord-pool-group">
            <div className="chord-pool-group-title">
              <strong>{group.name}</strong>{" "}
              <span className="text-soft">{group.description}</span>
            </div>

            {/* Chips individuales de acordes */}
            <div className="chord-pool-chips">
              {group.degrees.map((d) => {
                const degree = sevenths ? withSeventh(d.degree, scale) : d.degree;
                const full = getFullExplanation(degree, scale);
                const role = functionalRole(degree, scale);

                return (
                  <button
                    key={d.degree}
                    className={`chip chord-pool-chip role-${role}`}
                    onClick={() => onInsert(degree)}
                    title={
                      `${full.origin}\n` +
                      `${full.func}\n` +
                      `${full.movement}\n` +
                      `${full.color}\n` +
                      `${full.styleUsage}`
                    }
                  >
                    <strong>{degreeToChordName(keyName, degree)}</strong>{" "}
                    <span style={{ fontSize: 11, opacity: 0.7 }}>
                      ({formatDegree(degree)})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};

export default ChordPool;
