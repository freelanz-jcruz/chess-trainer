import type { Chess, PieceSymbol } from 'chess.js';
import { makeChess } from '@/lib/chess/game';
import type { Analysis, AnalyzeOptions, Engine } from './engine';
import { assessMove } from './evaluate';
import { scoreForMover } from './evaluate-move';

/**
 * Por qué una jugada es un error (fase 8d, PLAN §12.5), con reglas sobre lo que Stockfish ya ha calculado.
 * Solo datos: el texto lo pone `explainText` (lib/i18n/explain.ts). Si ninguna regla encaja no hay
 * explicación: es preferible no decir nada a decir algo falso.
 */
export type Explanation =
  | { kind: 'allowsMate'; mateIn: number; line: string[] }
  | { kind: 'missesMate'; mateIn: number }
  | { kind: 'stalemate' }
  | { kind: 'allowsPromotion'; line: string[] }
  | { kind: 'losesMaterial'; loss: MaterialLoss; line: string[] };

export type LostPiece = Exclude<PieceSymbol, 'k'>;
/** Lo que se pierde: una pieza (quizá a cambio de otra), la calidad, o varios peones. */
export type MaterialLoss =
  | { type: 'piece'; piece: Exclude<LostPiece, 'p'>; for?: LostPiece }
  /** Un caballo o un alfil, sin decir cuál: hubo cambios entre ellos y nombrar uno confundiría. */
  | { type: 'minor'; for?: LostPiece }
  | { type: 'exchange' }
  | { type: 'pawns'; count: number };

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
/** Material mínimo (en puntos) para hablar de pérdida o de ganancia. */
const MIN_SWING = 2;
/** Medias jugadas de la línea que se miran: más allá, la cola de la línea de Stockfish no es fiable. */
const HORIZON = 10;
/** Medias jugadas que se enseñan como mucho: si la pérdida tarda más en verse, no se explica. */
const MAX_LINE = 5;
/** Lo mismo cuando solo se pierden peones: en líneas largas es fácil que se recuperen. */
const MAX_PAWN_LINE = 3;
/** Un mate más largo que esto no le dice nada a quien está aprendiendo. */
const MAX_MISSED_MATE = 5;
/** Parte del material perdido que debe verse también en la valoración: si no, la cuenta de piezas engaña. */
const MIN_EVAL_SHARE = 0.75;

/** Saldo respecto a la posición inicial tras una media jugada de la línea. */
type Point = {
  net: number;
  /** Nada pendiente: ni jaque, ni captura o coronación en la jugada siguiente. */
  quiet: boolean;
  lost: LostPiece[];
  won: LostPiece[];
  /** El rival tiene en el tablero una pieza coronada en esta línea. */
  rivalPromoted: boolean;
  /** Alguien ha coronado: las listas de piezas ya no cuentan bien lo que se pierde. */
  promotion: boolean;
};

const play = (chess: Chess, uci: string) => {
  try {
    return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return null;
  }
};

function follow(fen: string, line: string[], horizon = HORIZON): Point[] {
  const chess = makeChess(fen);
  const me = chess.turn();
  const points: Point[] = [];
  let net = 0;
  const lost: LostPiece[] = [];
  const won: LostPiece[] = [];
  let rivalQueen: string | null = null;
  let promotion = false;
  for (const uci of line.slice(0, horizon + 1)) {
    const move = play(chess, uci);
    if (!move) break;
    if ((move.captured || move.promotion) && points.length) points[points.length - 1].quiet = false;
    const sign = move.color === me ? 1 : -1;
    if (move.captured) {
      net += sign * VALUE[move.captured];
      (sign > 0 ? won : lost).push(move.captured as LostPiece);
    }
    if (move.promotion) {
      net += sign * (VALUE[move.promotion] - VALUE.p);
      promotion = true;
    }
    if (sign < 0 && (move.promotion || move.from === rivalQueen)) rivalQueen = move.to;
    else if (move.to === rivalQueen) rivalQueen = null;
    points.push({ net, quiet: !chess.inCheck(), lost: [...lost], won: [...won], rivalPromoted: rivalQueen !== null, promotion });
  }
  // De la última no se sabe qué viene después, salvo que la partida termine ahí.
  if (points.length && !chess.isGameOver()) points[points.length - 1].quiet = false;
  return points;
}

/** Primer punto tranquilo a partir del cual se cumple `test` en todos los puntos tranquilos que quedan; -1 si no hay. */
function settled(points: Point[], test: (p: Point) => boolean): number {
  let found = -1;
  for (let i = points.length - 1; i >= 0; i--) {
    if (!points[i].quiet) continue;
    if (!test(points[i])) break;
    found = i;
  }
  return found;
}

/**
 * Qué se pierde, o null si es una mezcla sin nombre claro: un «pierdes material» a secas enseña poco y falla más.
 * Quita de las dos listas las piezas cambiadas entre sí (alfil y caballo valen lo mismo).
 */
function nameLoss({ lost, won, promotion }: Point): MaterialLoss | null {
  if (promotion) return null;
  const rest = [...won];
  const take = (types: LostPiece[]) => {
    const i = rest.findIndex((p) => types.includes(p));
    if (i >= 0) rest.splice(i, 1);
    return i >= 0;
  };
  const isMinor = (p: LostPiece) => p === 'b' || p === 'n';
  const net = lost.filter((p) => !take([p])).filter((p) => !(isMinor(p) && take(['b', 'n'])));
  const swapped = won.some(isMinor) && lost.filter(isMinor).length > 1;
  const pieces = net.filter((p) => p !== 'p') as Exclude<LostPiece, 'p'>[];
  if (!pieces.length && !rest.length && net.length >= 2) return { type: 'pawns', count: net.length };
  if (pieces.length !== 1) return null;
  if (rest.length > 1) return null;
  if (pieces[0] === 'r' && (rest[0] === 'b' || rest[0] === 'n')) return { type: 'exchange' };
  const gained = rest.length ? { for: rest[0] } : {};
  return swapped && isMinor(pieces[0]) ? { type: 'minor', ...gained } : { type: 'piece', piece: pieces[0], ...gained };
}

/**
 * ¿Puede quien mueve en `chess` ganar material con una captura? Cuenta las piezas sin defensa y las que valen
 * más que la que captura. Si la línea termina así, la pérdida no está cerrada: quizá se recupera luego.
 */
function canWinMaterial(chess: Chess): boolean {
  return chess.moves({ verbose: true }).some((m) => {
    if (!m.captured) return false;
    const gain = VALUE[m.captured];
    chess.move(m);
    const defended = chess.moves({ verbose: true }).some((reply) => reply.to === m.to);
    chess.undo();
    return (defended ? gain - VALUE[m.piece] : gain) >= MIN_SWING;
  });
}

/**
 * ¿Quien pierde material mueve en la línea una pieza, sin capturar nada, a una casilla donde luego se la capturan?
 * Entonces la entrega (para evitar algo peor), y la jugada que se explica no es la que la pierde.
 */
function givesAway(chess: Chess): boolean {
  const [first, ...line] = chess.history({ verbose: true });
  return line.some((capture, i) => {
    if (capture.color === first.color || !capture.captured) return false;
    const arrival = line.slice(0, i).findLast((m) => m.to === capture.to);
    return arrival !== undefined && arrival.color === first.color && !arrival.captured;
  });
}

/**
 * Explica la jugada `uci` hecha en `fen`, o devuelve null si no es un error o no hay una razón clara.
 * @param before análisis de `fen`
 * @param after  análisis de la posición tras la jugada
 */
export function explainMove(fen: string, uci: string, before: Analysis, after: Analysis): Explanation | null {
  const { verdict, reason, loss: evalLoss } = assessMove(before.score, scoreForMover(after));
  if (verdict !== 'mistake' && verdict !== 'blunder') return null;
  const chess = makeChess(fen);
  if (!play(chess, uci)) return null;

  if (reason === 'allowsMate') {
    return after.pv.length ? { kind: 'allowsMate', mateIn: Math.abs(after.score.value), line: after.pv } : null;
  }
  if (chess.isStalemate()) return { kind: 'stalemate' };
  if (reason === 'missesMate') {
    return before.score.value <= MAX_MISSED_MATE ? { kind: 'missesMate', mateIn: before.score.value } : null;
  }
  // Con un mate de por medio (ya estaba perdido o sigue ganado) contar piezas no explica nada.
  if (before.score.type === 'mate' || after.score.type === 'mate') return null;

  const played = follow(fen, [uci, ...after.pv]);
  const best = follow(fen, before.pv);
  const bestEnd = best.findLast((p) => p.quiet);
  const playedEnd = played.findLast((p) => p.quiet);
  // Sin un punto tranquilo en las dos líneas no se puede comparar: quizá se perdía lo mismo de todas formas.
  if (!bestEnd || !playedEnd || bestEnd.net - playedEnd.net < MIN_SWING) return null;
  if (evalLoss === null || evalLoss < MIN_EVAL_SHARE * (bestEnd.net - playedEnd.net)) return null;

  if (playedEnd.net > -MIN_SWING) return null;
  const at = settled(played, (p) => p.net <= -MIN_SWING && bestEnd.net - p.net >= MIN_SWING);
  if (at < 1) return null;
  const point = played[at];
  // La línea acaba en la última captura (o coronación): lo que sigue ya no cambia el material.
  let end = at;
  while (end > 0 && played[end - 1].net === point.net) end--;
  if (end < 1 || end > MAX_LINE) return null;
  const line = after.pv.slice(0, end);
  // Coronar en torre o alfil solo pasa cuando da igual (la capturan enseguida): enseñarlo confunde.
  if (line.some((u) => u.length > 4 && u[4] !== 'q')) return null;
  if (point.rivalPromoted) return { kind: 'allowsPromotion', line };
  for (const u of line) play(chess, u);
  if (canWinMaterial(chess) || givesAway(chess)) return null;
  const loss = nameLoss(point);
  if (!loss) return null;
  if (loss.type === 'pawns' && line.length > MAX_PAWN_LINE) return null;
  return { kind: 'losesMaterial', loss, line };
}

/**
 * ¿Se confirma lo que dice la explicación? El análisis de la jugada puede no ver que el material se recupera
 * justo después de la línea que se enseña, así que se analiza también esa posición final. Los mates ya son seguros.
 */
export async function confirmExplanation(engine: Engine, fen: string, uci: string, e: Explanation, opts: AnalyzeOptions): Promise<boolean> {
  if (e.kind !== 'losesMaterial' && e.kind !== 'allowsPromotion') return true;
  const shown = [uci, ...e.line];
  const chess = makeChess(fen);
  for (const u of shown) play(chess, u);
  if (chess.isGameOver()) return true;
  const { pv } = await engine.analyze(chess.fen(), opts);
  const points = follow(fen, [...shown, ...pv], shown.length + HORIZON);
  const claimed = points[shown.length - 1].net;
  const final = points.slice(shown.length - 1).findLast((p) => p.quiet);
  // Un peón de diferencia no cambia la explicación.
  return final !== undefined && final.net <= Math.min(claimed + 1, -MIN_SWING);
}
