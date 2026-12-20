import { Chess } from 'chess.js';
import type { Color } from '@/lib/chess/game';
import { normalizeReview, type MoveReview } from './review';

/** Cómo termina una partida. */
/** `declared`: resultado escrito en un PGN cargado que no se deduce del tablero (abandono, tiempo, tablas acordadas). */
export type EndReason = 'checkmate' | 'stalemate' | 'repetition' | 'fiftyMoves' | 'insufficient' | 'resign' | 'declared';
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
  /** Modo entrenamiento: antes de que responda Stockfish, avisa si la jugada propia es un error grave (fase 8c). */
  training?: boolean;
  /** Valoración de las jugadas propias, una vez analizada la partida terminada (ver review.ts). */
  review?: MoveReview[];
  /** Partida cargada de un PGN (ver parsePgn): sus jugadores y, si lo trae, el resultado. */
  imported?: { white: string; black: string; result?: GameResult };
};

const RESULTS: readonly GameResult[] = ['1-0', '0-1', '1/2-1/2'];
const START_FEN = new Chess().fen();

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
export function gameEnd(chess: Chess, game: Pick<SavedGame, 'color' | 'resigned' | 'imported'>): GameEnd | null {
  if (game.resigned) return win(game.color === 'white' ? 'black' : 'white', 'resign');
  if (chess.isCheckmate()) return win(chess.turn() === 'w' ? 'black' : 'white', 'checkmate');
  if (chess.isStalemate()) return draw('stalemate');
  if (chess.isInsufficientMaterial()) return draw('insufficient');
  if (chess.isThreefoldRepetition()) return draw('repetition');
  if (chess.isDrawByFiftyMoves()) return draw('fiftyMoves');
  const declared = game.imported?.result;
  if (declared) return declared === '1/2-1/2' ? draw('declared') : win(declared === '1-0' ? 'white' : 'black', 'declared');
  return null;
}

export type ParsedPgn = {
  moves: string[];
  white: string;
  black: string;
  /** Resultado del PGN (sin «*», que es una partida sin terminar). */
  result?: GameResult;
  /** Fecha (AAAA-MM-DD) si el PGN la trae completa. */
  date?: string;
};

/**
 * Lee un PGN (texto de un fichero o pegado). Admite comentarios y variantes (se ignoran) y solo partidas
 * desde la posición inicial: la app no guarda otra posición de partida.
 */
export function parsePgn(text: string): { ok: true; game: ParsedPgn } | { ok: false; error: 'invalid' | 'customStart' | 'empty' } {
  const chess = new Chess();
  try {
    chess.loadPgn(text.trim());
  } catch {
    return { ok: false, error: 'invalid' };
  }
  const headers = chess.getHeaders();
  const history = chess.history({ verbose: true });
  if (history.length && history[0].before !== START_FEN) return { ok: false, error: 'customStart' };
  if (!history.length) return { ok: false, error: headers.FEN && headers.FEN !== START_FEN ? 'customStart' : 'empty' };
  const name = (v?: string) => (v && v !== '?' ? v : '');
  const date = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(headers.Date ?? '');
  return {
    ok: true,
    game: {
      moves: history.map((m) => m.from + m.to + (m.promotion ?? '')),
      white: name(headers.White),
      black: name(headers.Black),
      ...(RESULTS.includes(headers.Result as GameResult) && { result: headers.Result as GameResult }),
      ...(date && { date: `${date[1]}-${date[2]}-${date[3]}` }),
    },
  };
}

/** Color de la persona en un PGN, si uno de los jugadores se llama como ella en la app («Tú», «You»). */
export function guessColor(game: Pick<ParsedPgn, 'white' | 'black'>, youNames: readonly string[]): Color | null {
  const isYou = (n: string) => youNames.some((y) => y.toLowerCase() === n.toLowerCase());
  if (isYou(game.white) && !isYou(game.black)) return 'white';
  if (isYou(game.black) && !isYou(game.white)) return 'black';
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
  // Una partida cargada conserva sus jugadores; la del otro bando, si estaba vacío, es Stockfish (se siguió jugando).
  const imported = game.imported;
  const you = (c: Color) => (imported ? imported[c] || names.you : names.you);
  const rival = (c: Color) => (imported ? imported[c] || names.engine : names.engine);
  chess.setHeader('White', game.color === 'white' ? you('white') : rival('white'));
  chess.setHeader('Black', game.color === 'black' ? you('black') : rival('black'));
  chess.setHeader('Result', end?.result ?? '*');
  if (end?.reason === 'resign') chess.setHeader('Termination', 'resignation');
  chess.removeHeader('Round');
  return chess.pgn();
}

/**
 * La partida tal como estaba tras sus `n` primeras jugadas, para seguir jugando desde ahí contra Stockfish.
 * Se pierden las jugadas posteriores, el final (abandono o resultado del PGN) y la revisión, que ya no cuadran;
 * una partida cargada conserva los nombres de sus jugadores para el PGN.
 */
export function continueFrom(game: SavedGame, n: number): SavedGame {
  return {
    color: game.color,
    level: game.level,
    moves: game.moves.slice(0, Math.max(0, n)),
    date: game.date,
    ...(game.training && { training: true }),
    ...(game.imported && { imported: { white: game.imported.white, black: game.imported.black } }),
  };
}

/** Valida una partida leída del progreso guardado; null si no tiene el formato esperado. */
export function normalizeGame(data: unknown): SavedGame | null {
  if (typeof data !== 'object' || data === null) return null;
  const g = data as Partial<SavedGame>;
  if (g.color !== 'white' && g.color !== 'black') return null;
  if (typeof g.level !== 'number' || !Array.isArray(g.moves) || !g.moves.every((m) => typeof m === 'string')) return null;
  const review = normalizeReview(g.review, g.moves);
  return {
    color: g.color,
    level: g.level,
    moves: g.moves,
    date: typeof g.date === 'string' ? g.date : '',
    ...(g.resigned && { resigned: true }),
    ...(g.training === true && { training: true }),
    ...(review && { review }),
    ...(g.imported && {
      imported: {
        white: String(g.imported.white ?? ''),
        black: String(g.imported.black ?? ''),
        ...(RESULTS.includes(g.imported.result as GameResult) && { result: g.imported.result }),
      },
    }),
  };
}
