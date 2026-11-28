import type { Engine } from '@/lib/engine/engine';
import { scoreToPawns } from '@/lib/engine/evaluate';

/**
 * Niveles del rival en la partida libre (1 = el más flojo).
 *
 * Stockfish no sabe jugar flojo de forma creíble: su fuerza mínima (UCI_Elo 1320) ya es demasiada para quien
 * empieza. En los niveles bajos se le piden varias candidatas (`multiPv`) con poca profundidad y se elige una
 * al azar entre las que no pierden más de `margin` peones respecto a la mejor; a veces (`best`) juega la mejor.
 * Así falla de vez en cuando, como una persona, en lugar de regalar piezas al azar en cada jugada.
 * En los altos se usa la fuerza limitada del propio motor (`elo`).
 *
 * Valores de partida: hay que calibrarlos jugando.
 */
export type PlayLevel =
  | { kind: 'pick'; multiPv: number; depth: number; margin: number; best: number }
  | { kind: 'elo'; elo: number; movetime: number };

export const PLAY_LEVELS: readonly PlayLevel[] = [
  { kind: 'pick', multiPv: 8, depth: 4, margin: 5, best: 0.15 },
  { kind: 'pick', multiPv: 6, depth: 6, margin: 3, best: 0.25 },
  { kind: 'pick', multiPv: 5, depth: 8, margin: 1.8, best: 0.35 },
  { kind: 'pick', multiPv: 4, depth: 10, margin: 1, best: 0.5 },
  { kind: 'elo', elo: 1400, movetime: 400 },
  { kind: 'elo', elo: 1700, movetime: 500 },
  { kind: 'elo', elo: 2000, movetime: 600 },
  { kind: 'elo', elo: 2400, movetime: 800 },
];

export const LEVEL_COUNT = PLAY_LEVELS.length;
export const DEFAULT_PLAY_LEVEL = 1;

/** Nivel válido (1…LEVEL_COUNT) a partir de un valor guardado. */
export const clampLevel = (n: unknown) =>
  typeof n === 'number' && Number.isInteger(n) ? Math.max(1, Math.min(LEVEL_COUNT, n)) : DEFAULT_PLAY_LEVEL;

/** Elo aproximado de cada nivel, para orientar (los bajos son una estimación). */
export const levelElo = (n: number): number => {
  const l = PLAY_LEVELS[clampLevel(n) - 1];
  return l.kind === 'elo' ? l.elo : [600, 800, 1000, 1200][clampLevel(n) - 1];
};

/**
 * Jugada del rival en `fen` (UCI), o null si la partida ha terminado.
 * `random` se puede sustituir en los tests para que la elección sea reproducible.
 */
export async function chooseMove(engine: Engine, fen: string, level: number, random = Math.random): Promise<string | null> {
  const l = PLAY_LEVELS[clampLevel(level) - 1];
  if (l.kind === 'elo') return (await engine.analyze(fen, { movetime: l.movetime, elo: l.elo })).bestMove;

  const a = await engine.analyze(fen, { depth: l.depth, multiPv: l.multiPv });
  const lines = a.lines ?? (a.bestMove ? [{ move: a.bestMove, score: a.score, pv: a.pv }] : []);
  if (lines.length === 0) return a.bestMove;
  if (random() < l.best) return lines[0].move;
  const top = scoreToPawns(lines[0].score);
  // Nunca se deja escapar un mate en una: hasta quien empieza lo ve casi siempre.
  if (lines[0].score.type === 'mate' && lines[0].score.value === 1) return lines[0].move;
  const candidates = lines.filter((line) => top - scoreToPawns(line.score) <= l.margin);
  return candidates[Math.floor(random() * candidates.length)]?.move ?? lines[0].move;
}
