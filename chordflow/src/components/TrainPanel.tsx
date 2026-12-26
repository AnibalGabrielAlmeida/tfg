// --------------------------------------------------
// Componente TrainPanel (modo Entrenar)
// --------------------------------------------------
// Suena una progresión, la persona la reconstruye con los mismos grados que
// usa el editor y recibe una explicación por cada acorde equivocado. El
// ejercicio sale de un nivel o de un enlace compartido (#ejercicio=...).
// --------------------------------------------------

import { useEffect, useState } from "react";
import { playOnce, stop } from "../modules/audio/player";
import type { ChordBlock } from "../modules/progression/types";
import { functionalRole } from "../modules/theory/functions";
import { degreeToChordName, formatDegree, type RomanDegree } from "../modules/theory/chord";
import {
  CADENCE,
  HASH_PREFIX,
  LEVELS,
  decodeExercise,
  explainMistake,
  generateExercise,
  judge,
  optionsFor,
  type Exercise,
  type Verdict,
} from "../modules/training/exercise";

type Props = {
  /** Bloque que está sonando, para resaltar su casillero */
  activeBlockId: string | null;

  /** Lleva la progresión del ejercicio al editor */
  onOpenInEditor: (exercise: Exercise) => void;
};

const VERDICT_LABEL: Record<Verdict, string> = {
  ok: "✓ Correcto",
  function: "≈ Función correcta",
  wrong: "✗ Otro acorde",
};

export default function TrainPanel({ activeBlockId, onOpenInEditor }: Props) {
  const [shared, setShared] = useState(() => decodeExercise(window.location.hash));
  const [badLink, setBadLink] = useState(
    () => !shared && window.location.hash.startsWith(HASH_PREFIX)
  );
  const [level, setLevel] = useState(0);
  const [exercise, setExercise] = useState<Exercise>(() => shared ?? generateExercise(0));
  const [answer, setAnswer] = useState<(RomanDegree | null)[]>(() =>
    exercise.blocks.map(() => null)
  );
  const [selected, setSelected] = useState(0);
  const [checked, setChecked] = useState(false);
  const [audioError, setAudioError] = useState(false);

  useEffect(() => stop, []);

  const { key, scale, bpm, blocks } = exercise;
  const options = shared ? optionsFor(exercise) : LEVELS[level].degrees;
  const complete = answer.every((d) => d !== null);
  const results = checked
    ? blocks.map((b, i) => ({
        given: answer[i]!,
        expected: b.degree,
        verdict: judge(answer[i]!, b.degree, scale),
      }))
    : [];
  const hits = results.filter((r) => r.verdict === "ok").length;
  const functionHits = results.filter((r) => r.verdict !== "wrong").length;

  function listen(toPlay: ChordBlock[], withCadence = false) {
    setAudioError(false);
    playOnce(toPlay, bpm, key, withCadence ? CADENCE[scale] : []).catch(() => setAudioError(true));
  }

  function startNew(nextLevel: number) {
    stop();
    const next = generateExercise(nextLevel);
    // El enlace ya no corresponde a lo que hay en pantalla
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    setShared(null);
    setBadLink(false);
    setLevel(nextLevel);
    setExercise(next);
    reset(next);
  }

  function reset(target: Exercise = exercise) {
    setAnswer(target.blocks.map(() => null));
    setSelected(0);
    setChecked(false);
  }

  function place(degree: RomanDegree) {
    const next = answer.map((d, i) => (i === selected ? degree : d));
    setAnswer(next);
    const empty = next.indexOf(null);
    if (empty !== -1) setSelected(empty);
  }

  return (
    <section className="panel train-panel">
      {badLink && (
        <p className="alert alert-warning" role="alert">
          El enlace del ejercicio está incompleto o no es válido. Te dejamos uno nuevo.
        </p>
      )}

      <div className="train-row">
        {shared ? (
          <strong>Ejercicio compartido</strong>
        ) : (
          <label>
            Nivel{" "}
            <select
              className="chord-pool-select"
              value={level}
              onChange={(e) => startNew(Number(e.target.value))}
            >
              {LEVELS.map((l, i) => (
                <option key={l.label} value={i}>{l.label}</option>
              ))}
            </select>
          </label>
        )}
        <span className="text-soft">Tonalidad: {key} {scale === "minor" ? "menor" : "mayor"}</span>
      </div>

      <p className="train-help">
        Primero suena una cadencia ({CADENCE[scale].join("–")}) para ubicar la tonalidad y después la
        progresión. Reconstruila eligiendo un acorde para cada casillero.
      </p>

      <div className="train-row">
        <button type="button" className="btn btn-primary" onClick={() => listen(blocks, true)}>
          ▶ Escuchar
        </button>
        <button type="button" className="btn" onClick={() => listen(blocks)}>
          ▶ Sin cadencia
        </button>
        <button type="button" className="btn btn-ghost" onClick={stop}>Detener</button>
      </div>

      {audioError && (
        <p className="alert alert-warning" role="alert">
          No se pudo iniciar el audio. Revisá la conexión y probá de nuevo.
        </p>
      )}

      <ol className="train-slots">
        {blocks.map((b, i) => {
          const degree = answer[i];
          const verdict = results[i]?.verdict;
          return (
            <li key={b.id}>
              <button
                type="button"
                className={[
                  "train-slot",
                  !checked && i === selected ? "train-slot--selected" : "",
                  activeBlockId === b.id ? "train-slot--active" : "",
                  verdict ? `train-slot--${verdict}` : "",
                ].join(" ")}
                aria-label={`Acorde ${i + 1}: ${degree ? formatDegree(degree) : "sin responder"}`}
                aria-pressed={!checked && i === selected}
                disabled={checked}
                onClick={() => setSelected(i)}
              >
                <strong>{degree ? formatDegree(degree) : "?"}</strong>
                <span>{verdict ? VERDICT_LABEL[verdict] : `Acorde ${i + 1}`}</span>
              </button>
            </li>
          );
        })}
      </ol>

      {!checked ? (
        <>
          <div className="chord-pool-chips">
            {options.map((d) => (
              <button
                key={d}
                type="button"
                className={`chip chord-pool-chip role-${functionalRole(d, scale)}`}
                onClick={() => place(d)}
              >
                <strong>{formatDegree(d)}</strong>
                <span className="text-soft">{degreeToChordName(key, d)}</span>
              </button>
            ))}
          </div>
          <div className="train-row">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!complete}
              onClick={() => setChecked(true)}
            >
              Corregir
            </button>
          </div>
        </>
      ) : (
        <>
          <p role="status">
            <strong>{hits} de {blocks.length} acordes.</strong>{" "}
            Función tonal correcta en {functionHits} de {blocks.length}.
          </p>

          <ul className="train-feedback">
            {results.map(({ given, expected, verdict }, i) =>
              verdict === "ok" ? null : (
                <li key={blocks[i].id} className="card">
                  <p>
                    <strong>Acorde {i + 1}.</strong> {explainMistake(key, given, expected, scale)}
                  </p>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      listen([
                        { ...blocks[i], degree: given, durationBeats: 2 },
                        { ...blocks[i], degree: expected, durationBeats: 2 },
                      ])
                    }
                  >
                    ▶ Comparar: {formatDegree(given)} y después {formatDegree(expected)}
                  </button>
                </li>
              )
            )}
          </ul>

          <div className="train-row">
            {hits < blocks.length && (
              <button
                type="button"
                className="btn"
                onClick={() => listen(blocks.map((b, i) => ({ ...b, degree: answer[i]! })))}
              >
                ▶ Mi versión
              </button>
            )}
            <button type="button" className="btn" onClick={() => reset()}>Reintentar</button>
            <button type="button" className="btn" onClick={() => onOpenInEditor(exercise)}>
              Abrir en el editor
            </button>
            <button type="button" className="btn btn-primary" onClick={() => startNew(level)}>
              Nuevo ejercicio
            </button>
          </div>
        </>
      )}
    </section>
  );
}
