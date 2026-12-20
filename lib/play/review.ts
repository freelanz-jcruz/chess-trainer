import type { Analysis, Engine } from '@/lib/engine/engine';
import { assessMove, type Verdict } from '@/lib/engine/evaluate';
import { scoreForMover } from '@/lib/engine/evaluate-move';
import { confirmExplanation, explainMove, type Explanation, type MaterialLoss } from '@/lib/engine/explain';
import { playUci } from '@/lib/chess/game';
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
  /** Por qué es un error, si alguna regla lo explica (fase 8d). Las revisiones anteriores no lo tienen. */
  explanation?: Explanation;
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
    let explanation = explainMove(fens[ply], game.moves[ply], before, analyses[ply + 1]);
    if (explanation && !(await confirmExplanation(engine, fens[ply], game.moves[ply], explanation, { movetime }))) explanation = null;
    if (cancelled()) return null;
    reviews.push({ ply, verdict, loss, ...(reason && { reason }), best, ...(explanation && { explanation }) });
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

const isNumber = (x: unknown): x is number => typeof x === 'number';
const PIECES: readonly unknown[] = ['n', 'b', 'r', 'q'];

function validLoss(data: unknown): data is MaterialLoss {
  if (typeof data !== 'object' || data === null) return false;
  const l = data as Record<string, unknown>;
  const forOk = l.for === undefined || l.for === 'p' || PIECES.includes(l.for);
  if (l.type === 'piece') return PIECES.includes(l.piece) && forOk;
  if (l.type === 'minor') return forOk;
  if (l.type === 'pawns') return isNumber(l.count);
  return l.type === 'exchange';
}

/** ¿Es una explicación que esta versión sabe mostrar, con una línea legal desde `fen` (tras la jugada explicada)? */
function validExplanation(data: unknown, fen: string | undefined): data is Explanation {
  if (typeof data !== 'object' || data === null) return false;
  const e = data as Record<string, unknown>;
  if (e.kind === 'stalemate') return true;
  if (e.kind === 'missesMate') return isNumber(e.mateIn);
  if (!Array.isArray(e.line) || !e.line.length || !e.line.every((u) => typeof u === 'string')) return false;
  let at = fen;
  for (const uci of e.line as string[]) {
    at = at && playUci(at, uci)?.fenAfter;
    if (!at) return false;
  }
  return (e.kind === 'allowsMate' && isNumber(e.mateIn)) || e.kind === 'allowsPromotion' || (e.kind === 'losesMaterial' && validLoss(e.loss));
}

/** Valida la revisión leída del progreso guardado; se descarta entera si algo no cuadra. */
export function normalizeReview(data: unknown, moves: string[]): MoveReview[] | undefined {
  if (!Array.isArray(data)) return undefined;
  const ok = data.every(
    (r) => typeof r === 'object' && r !== null && typeof r.ply === 'number' && VERDICTS.includes(r.verdict) && (r.best === null || typeof r.best === 'string'),
  );
  if (!ok) return undefined;
  // Una explicación que no se entienda se quita; el resto de la revisión sigue sirviendo.
  const fens = positions(moves);
  return (data as MoveReview[]).map(({ explanation, ...r }) =>
    validExplanation(explanation, fens[r.ply + 1]) ? { ...r, explanation } : r,
  );
}
