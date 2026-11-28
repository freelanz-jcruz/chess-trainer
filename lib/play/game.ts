import { Chess } from 'chess.js';
import type { Color } from '@/lib/chess/game';
import { normalizeReview, type MoveReview } from './review';

/** Cómo termina una partida. */
export type EndReason = 'checkmate' | 'stalemate' | 'repetition' | 'fiftyMoves' | 'insufficient' | 'resign';
export type GameResult = '1-0' | '0-1' | '1/2-1/2';

/** Partida libre guardada en el progreso: con las jugadas se reconstruye todo (posición, repeticiones…). */
export type SavedGame = {
  /** Color con el que juega la persona. */
  color: Color;
  /** Nivel del rival (ver levels.ts). */
  level: number;
  /** Jugadas en UCI desde la posición inicial. */
  moves: string[];
  /** Día en que empezó (AAAA-MM-DD), para el PGN. */
  date: string;
  /** Solo si terminó por abandono: el resto de finales se deducen de las jugadas. */
  resigned?: boolean;
  /** Valoración de las jugadas propias, una vez analizada la partida terminada (ver review.ts). */
  review?: MoveReview[];
};

export type GameEnd = { result: GameResult; reason: EndReason; winner: Color | null };

/** Reconstruye la partida jugando todas sus jugadas; se detiene en la primera que no sea legal. */
export function replay(moves: string[]): Chess {
  const chess = new Chess();
  for (const uci of moves) {
    try {
      chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
      break;
    }
  }
  return chess;
}

const win = (winner: Color, reason: EndReason): GameEnd => ({ result: winner === 'white' ? '1-0' : '0-1', reason, winner });
const draw = (reason: EndReason): GameEnd => ({ result: '1/2-1/2', reason, winner: null });

/** Final de la partida, o null si sigue. Las tablas se aplican solas (sin que nadie las reclame). */
export function gameEnd(chess: Chess, game: Pick<SavedGame, 'color' | 'resigned'>): GameEnd | null {
  if (game.resigned) return win(game.color === 'white' ? 'black' : 'white', 'resign');
  if (chess.isCheckmate()) return win(chess.turn() === 'w' ? 'black' : 'white', 'checkmate');
  if (chess.isStalemate()) return draw('stalemate');
  if (chess.isInsufficientMaterial()) return draw('insufficient');
  if (chess.isThreefoldRepetition()) return draw('repetition');
  if (chess.isDrawByFiftyMoves()) return draw('fiftyMoves');
  return null;
}

/** Jugadas en SAN (notación inglesa; la interfaz la traduce con useSan). */
export const sanMoves = (chess: Chess) => chess.history();

/** Posición tras las `n` primeras jugadas (para revisar la partida). */
export function fenAt(moves: string[], n: number): string {
  return replay(moves.slice(0, n)).fen();
}

/** PGN de la partida, para analizarla en otra herramienta. `names` ya va en el idioma de la página. */
export function toPgn(game: SavedGame, names: { you: string; engine: string; event: string; site: string }): string {
  const chess = replay(game.moves);
  const end = gameEnd(chess, game);
  chess.setHeader('Event', names.event);
  chess.setHeader('Site', names.site);
  chess.setHeader('Date', game.date.replaceAll('-', '.'));
  chess.setHeader('White', game.color === 'white' ? names.you : names.engine);
  chess.setHeader('Black', game.color === 'black' ? names.you : names.engine);
  chess.setHeader('Result', end?.result ?? '*');
  if (end?.reason === 'resign') chess.setHeader('Termination', 'resignation');
  chess.removeHeader('Round');
  return chess.pgn();
}

/** Valida una partida leída del progreso guardado; null si no tiene el formato esperado. */
export function normalizeGame(data: unknown): SavedGame | null {
  if (typeof data !== 'object' || data === null) return null;
  const g = data as Partial<SavedGame>;
  if (g.color !== 'white' && g.color !== 'black') return null;
  if (typeof g.level !== 'number' || !Array.isArray(g.moves) || !g.moves.every((m) => typeof m === 'string')) return null;
  return {
    color: g.color,
    level: g.level,
    moves: g.moves,
    date: typeof g.date === 'string' ? g.date : '',
    ...(g.resigned && { resigned: true }),
    ...(normalizeReview(g.review) && { review: normalizeReview(g.review) }),
  };
}
