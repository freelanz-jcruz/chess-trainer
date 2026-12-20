import { makeChess } from '@/lib/chess/game';
import { formatMoveList } from '@/lib/chess/notation';
import type { Explanation } from '@/lib/engine/explain';
import { getMessages } from './index';
import type { Locale } from './locales';

/** Más jugadas de un mate cansan: se enseña entero hasta mate en 2 y, si es más largo, solo cómo empieza. */
const FULL_MATE = 2;

/** Frase que explica un error (ver explainMove). `fen` y `uci`: la posición de antes y la jugada hecha. */
export function explainText(e: Explanation, fen: string, uci: string, locale: Locale): string {
  const t = getMessages(locale).explain;
  /** Jugadas desde la respuesta del rival, con su número y en la notación del idioma. */
  const moves = (line: string[]) => {
    const chess = makeChess(fen);
    const startPly = (chess.moveNumber() - 1) * 2 + (chess.turn() === 'w' ? 0 : 1) + 1;
    const sans = [uci, ...line].map((u) => chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san);
    return formatMoveList(sans.slice(1), startPly, locale);
  };
  switch (e.kind) {
    case 'allowsMate':
      return t.allowsMate(e.mateIn, moves(e.mateIn <= FULL_MATE ? e.line.slice(0, 2 * e.mateIn - 1) : e.line.slice(0, 1)));
    case 'missesMate':
      return t.missesMate(e.mateIn);
    case 'stalemate':
      return t.stalemate;
    case 'allowsPromotion':
      return t.allowsPromotion(moves(e.line));
    case 'losesMaterial': {
      const line = moves(e.line);
      switch (e.loss.type) {
        case 'piece':
          return e.loss.for ? t.losesPieceFor(e.loss.piece, e.loss.for, line) : t.losesPiece(e.loss.piece, line);
        case 'minor':
          return e.loss.for ? t.losesMinorFor(e.loss.for, line) : t.losesMinor(line);
        case 'exchange':
          return t.losesExchange(line);
        case 'pawns':
          return t.losesPawns(e.loss.count, line);
      }
    }
  }
}
