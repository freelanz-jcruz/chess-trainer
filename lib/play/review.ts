import type { Analysis, Engine } from '@/lib/engine/engine';
import { assessMove, type Verdict } from '@/lib/engine/evaluate';
import { scoreForMover } from '@/lib/engine/evaluate-move';
import { gameEnd, replay, type SavedGame } from './game';

/** Valoración de una jugada propia en la revisión de la partida (fase 8b). */
export type MoveReview = {
  /** Índice de la jugada en `game.moves` (0 = la primera de las blancas). */
  ply: number;
  verdict: Verdict;
  /** Peones perdidos respecto a la mejor; null si hay un mate de por medio. */
  loss: number | null;
  reason?: 'missesMate' | 'allowsMate';
  /** Mejor jugada según Stockfish (UCI), para dibujarla como flecha. */
  best: string | null;
};

/** Tiempo de análisis por posición: unos 30 s en una partida de 40 jugadas. */
export const REVIEW_MS = 400;

/** Valoraciones que cuentan como fallo y salen en la lista de errores. */
export const isError = (v: Verdict) => v === 'inaccuracy' || v === 'mistake' || v === 'blunder';

/** Posiciones de la partida, de la inicial a la final (una más que jugadas). */
export function positions(moves: string[]): string[] {
  const chess = replay([]);
  const fens = [chess.fen()];
  for (const uci of moves) {
    try {
      chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
      break;
    }
    fens.push(chess.fen());
  }
  return fens;
}

/**
 * Analiza cada posición una vez y valora las jugadas propias con la misma tabla que los ejercicios
 * (assessMove): la de Stockfish es «correcta» y el resto se clasifica por lo que pierde.
 * Devuelve null si se cancela (`cancelled()`) antes de terminar.
 */
export async function reviewGame(
  engine: Engine,
  game: SavedGame,
  { onProgress, cancelled = () => false, movetime = REVIEW_MS }: { onProgress?: (done: number, total: number) => void; cancelled?: () => boolean; movetime?: number } = {},
): Promise<MoveReview[] | null> {
  const fens = positions(game.moves);
  const end = gameEnd(replay(game.moves), game);
  const analyses: Analysis[] = [];
  for (let i = 0; i < fens.length; i++) {
    if (cancelled()) return null;
    let a = await engine.analyze(fens[i], { movetime });
    // Stockfish no ve la historia: unas tablas por repetición o por las 50 jugadas valen 0 aunque él no lo sepa.
    if (i === fens.length - 1 && end && end.winner === null) a = { ...a, score: { type: 'cp', value: 0 } };
    analyses.push(a);
    onProgress?.(i + 1, fens.length);
  }
  if (cancelled()) return null;

  const mine = game.color === 'white' ? 0 : 1;
  const reviews: MoveReview[] = [];
  for (let ply = mine; ply < fens.length - 1; ply += 2) {
    const before = analyses[ply];
    const best = before.bestMove;
    if (game.moves[ply] === best) {
      reviews.push({ ply, verdict: 'correct', loss: 0, best });
      continue;
    }
    const { verdict, loss, reason } = assessMove(before.score, scoreForMover(analyses[ply + 1]));
    reviews.push({ ply, verdict, loss, ...(reason && { reason }), best });
  }
  return reviews;
}

/** Cuántas jugadas hay de cada valoración. */
export function countVerdicts(reviews: MoveReview[]): Record<Verdict, number> {
  const counts: Record<Verdict, number> = { correct: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
  for (const r of reviews) counts[r.verdict]++;
  return counts;
}

const VERDICTS: readonly Verdict[] = ['correct', 'good', 'inaccuracy', 'mistake', 'blunder'];

/** Valida la revisión leída del progreso guardado; se descarta entera si algo no cuadra. */
export function normalizeReview(data: unknown): MoveReview[] | undefined {
  if (!Array.isArray(data)) return undefined;
  const ok = data.every(
    (r) => typeof r === 'object' && r !== null && typeof r.ply === 'number' && VERDICTS.includes(r.verdict) && (r.best === null || typeof r.best === 'string'),
  );
  return ok ? (data as MoveReview[]) : undefined;
}
