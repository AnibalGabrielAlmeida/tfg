// --------------------------------------------------
// Plataforma Web Interactiva Para La Creación y Exploración De Progresiones Armónicas
// Módulo: Motor de audio (Tone.js)
// --------------------------------------------------
// Responsabilidades principales:
//
// - Inicializar y gestionar el instrumento principal (Rhodes Sampler)
//   a través de createEPInstrument().
// - Programar la reproducción de una progresión completa sobre el
//   Tone.Transport con un loop 4/4 estable (basado en Ticks).
// - Aplicar humanización ligera mediante micro-variaciones de tiempo
//   y dinámica (velocity).
// - Generar voicings de acordes utilizando drop-2 y smooth voice leading
//   entre acordes consecutivos.
// - Reprogramar la progresión de forma limpia en el próximo downbeat,
//   para evitar cortes bruscos al cambiar de progresión durante la
//   reproducción.
// --------------------------------------------------

import * as Tone from "tone";
import type { ChordBlock } from "../progression/types";
import { chordNotesFromDegree } from "../theory/roman";
import { applyVoicing, rootBass, smoothVoiceLeading } from "../theory/voicings";
import { createEPInstrument } from "./fxChain";
import { getNextDownbeatSwap } from "./downbeat";

// --------------------------------------------------
// 🎛️ Inicialización de transporte e instrumento
// --------------------------------------------------
const Transport = Tone.getTransport();
let instrument: Tone.Sampler | null = null;
let instrumentLoading: Promise<Tone.Sampler> | null = null;

/**
 * Garantiza que el instrumento principal (Rhodes Sampler)
 * esté inicializado antes de ser utilizado.
 *
 * Se guarda la promesa de carga para que dos llamadas simultáneas
 * (play y scheduleProgression al primer Play) compartan el mismo
 * sampler en lugar de crear dos.
 */
async function ensureInstrument() {
  if (!instrumentLoading) {
    instrumentLoading = createEPInstrument().then((s) => (instrument = s));
  }
  return instrumentLoading;
}

// --------------------------------------------------
// 🧠 Estado interno del motor de audio
// --------------------------------------------------
let scheduledIds: number[] = [];
let pendingReschedule: number | null = null;

// Fin del loop programado actualmente, en ticks
let loopEndTicks = 0;

/** Cambia con cada stop, para descartar un playOnce que aún esperaba la carga. */
let playOnceRequest = 0;

// Último voicing ejecutado (para aplicar smooth voice leading)
let lastVoicing: string[] | null = null;

// Listener para informar qué bloque de la progresión está activo
let activeBlockListener: ((id: string | null) => void) | null = null;

function notifyActiveBlock(id: string | null) {
  if (activeBlockListener) activeBlockListener(id);
}

// --------------------------------------------------
// Utilidades internas
// --------------------------------------------------

/**
 * Limpia todos los eventos previamente programados en el Transport.
 */
function clearScheduled() {
  scheduledIds.forEach((id) => Transport.clear(id));
  scheduledIds = [];
}

/**
 * Calcula la cantidad total de beats sumando las duraciones
 * de todos los bloques de la progresión.
 */
function totalBeats(blocks: ChordBlock[]) {
  return blocks.reduce((acc, b) => acc + b.durationBeats, 0);
}

/**
 * Aplica una pequeña variación al tiempo base para simular
 * interpretación humana (micro-delay de ±20 ms aprox.).
 */
function humanizeTime(baseTime: number): number {
  const jitter = Math.random() * 0.04 - 0.02; // ±20 ms
  return baseTime + jitter;
}

/**
 * Genera una velocity aleatoria en un rango acotado, para evitar
 * que todas las notas suenen con la misma intensidad.
 */
function humanizeVelocity(): number {
  return 0.65 + Math.random() * 0.35; // 0.65–1.0
}

// --------------------------------------------------
// ▶️ API pública
// --------------------------------------------------

/**
 * Permite que otros módulos (ej.: usePlayback) se suscriban
 * para recibir el ID del bloque actualmente activo.
 */
export function subscribeActiveBlock(
  listener: (id: string | null) => void
): void {
  activeBlockListener = listener;
}

/**
 * Inicia la reproducción del Transport luego de asegurarse
 * de que el contexto de audio y el instrumento estén listos.
 */
export async function play() {
  await Tone.start();
  await ensureInstrument();
  Transport.start("+0.02");
}

/**
 * Detiene la reproducción, libera notas sostenidas y limpia
 * la indicación de bloque activo.
 */
export function stop() {
  playOnceRequest++;
  Transport.stop();

  // Un cambio que esperaba su downbeat ya no aplica: el próximo Play
  // programa la progresión vigente desde cero.
  if (pendingReschedule !== null) {
    Transport.clear(pendingReschedule);
    pendingReschedule = null;
  }

  instrument?.releaseAll();
  notifyActiveBlock(null);
}

/**
 * Programa la progresión en el Transport con un loop basado en Ticks.
 *
 * Características:
 * - Timing preciso utilizando la resolución interna de Tone.Transport (PPQ).
 * - Humanización ligera de tiempo y dinámica.
 * - Voicings con drop-2 en el primer acorde y smooth voice leading
 *   en los siguientes, reutilizando el último voicing generado.
 * - Respeta un margen de seguridad (safetyTicks) antes del final
 *   del loop para evitar solapamientos de notas.
 */
export async function scheduleProgression(
  progression: ChordBlock[],
  bpm: number,
  key: string
) {
  const synth = await ensureInstrument();
  scheduleEvents(synth, progression, bpm, key);
}

/**
 * Toca un acorde: fundamental en el bajo y, arriba, drop-2 si es el primero
 * o el voicing más cercano al anterior en los siguientes.
 */
function triggerChord(
  synth: Tone.Sampler,
  key: string,
  degree: string,
  durTicks: number,
  time: number
) {
  const rawNotes = chordNotesFromDegree(key, degree);
  const voiced = lastVoicing
    ? smoothVoiceLeading(lastVoicing, rawNotes)
    : applyVoicing(rawNotes, "drop2");

  synth.triggerAttackRelease(
    [rootBass(rawNotes), ...voiced],
    Tone.Ticks(durTicks).toSeconds(),
    humanizeTime(time),
    humanizeVelocity()
  );
  lastVoicing = voiced;
}

/**
 * Parte sincrónica de scheduleProgression: reemplaza los eventos del
 * Transport sin esperar nada. Es la que se usa dentro de un callback del
 * Transport, donde un await dejaría pasar el tick que se quiere agendar.
 */
function scheduleEvents(
  synth: Tone.Sampler,
  progression: ChordBlock[],
  bpm: number,
  key: string
) {
  clearScheduled();
  lastVoicing = null;
  notifyActiveBlock(null);

  // Ajuste suave del tempo
  Transport.bpm.rampTo(bpm, 0.05);

  const ppq = Tone.Transport.PPQ;
  const beats = Math.max(1, totalBeats(progression));
  const loopStartTicks = 0;
  loopEndTicks = Math.round(beats * ppq);

  // Definición del loop en Ticks ("192i"): se pasan directamente, sin
  // convertir a segundos, para que un cambio de tempo en curso no desplace
  // los límites del loop.
  Transport.loop = true;
  Transport.loopStart = `${loopStartTicks}i`;
  Transport.loopEnd = `${loopEndTicks}i`;

  // Evento inicial para asegurar que no queden notas sostenidas
  const releaseId = Transport.schedule(() => synth.releaseAll(), "0:0:0");
  scheduledIds.push(releaseId);

  const safetyTicks = Math.max(1, Math.floor(ppq * 0.02));
  let cursorTicks = 0;

  progression.forEach((b) => {
    const startTicks = cursorTicks;
    const durTicks = Math.max(1, Math.floor(b.durationBeats * ppq));
    const maxEndTicks = loopEndTicks - safetyTicks;

    // Se acorta ligeramente la duración efectiva para evitar solapamientos
    const noteOffTicks = Math.min(
      startTicks + Math.floor(durTicks * 0.96),
      maxEndTicks
    );
    const effDurTicks = Math.max(1, noteOffTicks - startTicks);

    const id = Transport.schedule((time) => {
      try {
        // Notifica qué bloque acaba de comenzar a sonar
        notifyActiveBlock(b.id);

        if (startTicks === loopStartTicks) lastVoicing = null;
        triggerChord(synth, key, b.degree, effDurTicks, time);
      } catch (e) {
        console.warn("[schedule] chord error:", e);
      }
    }, Tone.Ticks(startTicks));

    scheduledIds.push(id);
    cursorTicks += durTicks;
  });
}

/**
 * Reprograma la progresión en el PRÓXIMO DOWNBEAT (inicio del siguiente
 * compás completo), evitando cortes abruptos cuando se actualizan
 * la progresión, el tempo o la tonalidad mientras el Transport
 * se encuentra en reproducción.
 *
 * El reemplazo de eventos ocurre un tick antes del downbeat (ver
 * getNextDownbeatSwap), de forma sincrónica, para que el acorde del
 * downbeat ya sea el de la progresión nueva.
 */
export async function rescheduleAtNextDownbeat(
  progression: ChordBlock[],
  bpm: number,
  key: string
) {
  const running = Tone.Transport.state === "started";

  // Si el transporte no está corriendo, programa y retorna
  if (!running) {
    await scheduleProgression(progression, bpm, key);
    return;
  }

  // Con el transporte corriendo el instrumento ya está cargado; se
  // obtiene aquí para que el callback no tenga que esperar nada.
  const synth = await ensureInstrument();

  // Si ya hay un reschedule pendiente, se limpia antes de programar otro
  if (pendingReschedule !== null) {
    Transport.clear(pendingReschedule);
    pendingReschedule = null;
  }

  const ticksPerMeasure = Tone.Transport.PPQ * 4;
  const { swapTick } = getNextDownbeatSwap(
    Tone.Transport.ticks,
    ticksPerMeasure,
    loopEndTicks
  );

  pendingReschedule = Transport.scheduleOnce(() => {
    pendingReschedule = null;
    scheduleEvents(synth, progression, bpm, key);
  }, Tone.Ticks(swapTick));
}

/** Cadencia que fija la tonalidad en el oído antes de un ejercicio. */
const CADENCE = ["I", "IV", "V", "I"];

/**
 * Toca una progresión una sola vez, sin loop, y se detiene al terminar.
 * Con withCadence suena antes una cadencia de un compás y un compás de
 * silencio; esos acordes no se informan como bloque activo.
 */
export async function playOnce(
  blocks: ChordBlock[],
  bpm: number,
  key: string,
  withCadence = false
) {
  stop();
  const request = playOnceRequest;

  await Tone.start();
  const synth = await ensureInstrument();
  if (request !== playOnceRequest) return;

  clearScheduled();
  lastVoicing = null;
  Transport.loop = false;
  Transport.bpm.value = bpm;

  const ppq = Transport.PPQ;
  let cursorTicks = 0;

  const add = (degree: string, beats: number, id: string | null) => {
    const durTicks = beats * ppq;
    scheduledIds.push(
      Transport.schedule((time) => {
        notifyActiveBlock(id);
        triggerChord(synth, key, degree, Math.floor(durTicks * 0.96), time);
      }, Tone.Ticks(cursorTicks))
    );
    cursorTicks += durTicks;
  };

  if (withCadence) {
    CADENCE.forEach((degree) => add(degree, 1, null));
    cursorTicks += 4 * ppq;
  }
  blocks.forEach((b) => add(b.degree, b.durationBeats, b.id));

  // El callback corre un poco antes de que suene: Draw espera al instante real
  scheduledIds.push(
    Transport.schedule((time) => {
      Tone.getDraw().schedule(() => {
        if (request === playOnceRequest) stop();
      }, time);
    }, Tone.Ticks(cursorTicks))
  );
  Transport.start("+0.05");
}
