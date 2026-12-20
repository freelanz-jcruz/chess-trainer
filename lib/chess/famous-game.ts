import { Chess } from 'chess.js';
import type { FamousGame } from '@/lib/content/schemas';
import { moveToUci, START_FEN } from './opening-line';

/** Una posición de la partida o de una variante, con la jugada que lleva a ella. */
export type GamePly = { ply: number; san: string; uci: string; fenBefore: string; fenAfter: string };

/** Reproduce jugadas SAN desde una posición. Lanza un error si alguna es ilegal. */
export function replay(sans: string[], fen = START_FEN, startPly = 0): GamePly[] {
  const chess = new Chess(fen);
  return sans.map((san, i) => {
    const fenBefore = chess.fen();
    const move = chess.move(san);
    return { ply: startPly + i, san: move.san, uci: moveToUci(move), fenBefore, fenAfter: chess.fen() };
  });
}

export const gameLine = (game: FamousGame): GamePly[] => replay(game.steps.map((s) => s.san));

/** La variante de una jugada: sustituye a esa jugada, así que parte de la posición anterior. */
export function variationLine(game: FamousGame, line: GamePly[], index: number): GamePly[] {
  const v = game.steps[index]?.variation;
  return v ? replay(v.moves, line[index].fenBefore, index) : [];
}
