import { describe, expect, it } from 'vitest';
import type { Analysis, Engine } from '@/lib/engine/engine';
import { confirmExplanation, explainMove, type Explanation } from '@/lib/engine/explain';
import { explainText } from '@/lib/i18n/explain';

/** Análisis de mentira: puntuación en centipeones (o «#n») y línea en UCI. */
const a = (score: number | `#${number}`, pv = ''): Analysis => {
  const line = pv.split(' ').filter(Boolean);
  return {
    bestMove: line[0] ?? null,
    score: typeof score === 'number' ? { type: 'cp', value: score } : { type: 'mate', value: Number(score.slice(1)) },
    pv: line,
    depth: 14,
  };
};

describe('explainMove', () => {
  // Torre y alfil blancos contra torre y dos peones: la torre negra de a5 captura en a2 y en e5.
  const FEN = '6k1/5ppp/8/r7/8/8/B4PPP/4R1K1 w - - 0 30';

  it('pieza que se deja capturar', () => {
    const e = explainMove(FEN, 'e1e5', a(300, 'a2c4 g7g6 g2g3'), a(400, 'a5e5 g2g3 g7g6'));
    expect(e).toEqual({ kind: 'losesMaterial', loss: { type: 'piece', piece: 'r' }, line: ['a5e5'] });
    expect(explainText(e!, FEN, 'e1e5', 'es')).toBe('Pierdes una torre: 30...Txe5');
    expect(explainText(e!, FEN, 'e1e5', 'en')).toBe('You lose a rook: 30...Rxe5');
  });

  it('una jugada buena o una imprecisión no se explican', () => {
    expect(explainMove(FEN, 'a2c4', a(300, 'a2c4 g7g6 g2g3'), a(-300, 'g7g6 g2g3 g8g7'))).toBeNull();
    expect(explainMove(FEN, 'h2h3', a(300, 'a2c4 g7g6 g2g3'), a(-230, 'a5a2 g2g3 g7g6'))).toBeNull();
  });

  it('si con la mejor jugada se perdía lo mismo, no se culpa a esta', () => {
    const e = explainMove(FEN, 'g2g3', a(300, 'h2h3 a5a2 g2g3 g7g6'), a(0, 'a5a2 h2h4 g7g6'));
    expect(e).toBeNull();
  });

  it('sin una posición tranquila para comparar, no se dice nada', () => {
    expect(explainMove(FEN, 'e1e5', a(300, 'a2f7'), a(400, 'a5e5 g2g3 g7g6'))).toBeNull();
  });

  it('un cambio de piezas iguales no es una pérdida', () => {
    const fen = '4r1k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 30';
    expect(explainMove(fen, 'e1e8', a(200, 'h2h3 h7h6 g2g3'), a(0, ''))).toBeNull();
  });

  it('pérdida tras una secuencia, con sus jugadas', () => {
    // El caballo de d4 da jaque en f3 y gana la torre de g1.
    const fen = '6k1/5ppp/8/8/3n4/8/4KP2/6R1 w - - 0 20';
    const e = explainMove(fen, 'e2d2', a(0, 'e2d3 d4f3 g1b1 g7g6'), a(500, 'd4f3 d2e3 f3g1 e3f4 g7g6'));
    expect(e).toMatchObject({ kind: 'losesMaterial', loss: { type: 'piece', piece: 'r' }, line: ['d4f3', 'd2e3', 'f3g1'] });
    expect(explainText(e!, fen, 'e2d2', 'es')).toBe('Pierdes una torre: 20...Cf3+ 21.Re3 Cxg1');
  });

  it('calidad, pieza a cambio de otra y peones', () => {
    // La torre captura un caballo defendido por un peón.
    const fen = '6k1/5ppp/8/2p5/3n4/8/5PPP/3R2K1 w - - 0 20';
    const best = a(0, 'g2g3 h7h6 h2h4');
    expect(explainMove(fen, 'd1d4', best, a(400, 'c5d4 g2g3 h7h6'))).toMatchObject({ loss: { type: 'exchange' } });
    const queen = fen.replace('3R2K1', '3Q2K1');
    const e = explainMove(queen, 'd1d4', best, a(800, 'c5d4 g2g3 h7h6'));
    expect(e).toMatchObject({ loss: { type: 'piece', piece: 'q', for: 'n' } });
    expect(explainText(e!, queen, 'd1d4', 'es')).toBe('Pierdes la dama a cambio de un caballo: 20...cxd4');
    const pawns = '6k1/5ppp/8/8/r3P2P/8/5PP1/3R2K1 w - - 0 20';
    const p = explainMove(pawns, 'g2g3', a(0, 'f2f3 h7h6 g2g3'), a(200, 'a4e4 d1d8 e4e8 d8d1 e8h8'));
    expect(p).toBeNull(); // solo un peón
  });

  it('mates: permitirlo, dejarlo escapar y ahogar', () => {
    const start = 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2';
    const allows = explainMove(start, 'g2g4', a(-50, 'e2e4'), a('#1', 'd8h4'));
    expect(allows).toEqual({ kind: 'allowsMate', mateIn: 1, line: ['d8h4'] });
    expect(explainText(allows!, start, 'g2g4', 'es')).toBe('Permite mate en 1: 2...Dh4#');

    const won = '7k/8/5K2/8/8/8/8/6Q1 w - - 0 60';
    expect(explainMove(won, 'f6f7', a('#1', 'g1g7'), a(-900, 'h8h7'))).toEqual({ kind: 'missesMate', mateIn: 1 });
    expect(explainMove(won, 'g1g6', a('#1', 'g1g7'), { ...a(0), depth: 0 })).toEqual({ kind: 'stalemate' });
  });

  it('un peón que corona y se captura enseguida no es «el rival corona»', () => {
    const fen = '6k1/8/8/8/8/8/2p3PP/RN4K1 w - - 0 11';
    const e = explainMove(fen, 'h2h3', a(0, 'b1a3 g8g7 a3c2 g7g6'), a(300, 'c2b1q a1b1 g8g7 b1b5 g7g6'));
    expect(e).toBeNull(); // con coronaciones de por medio no hay un nombre claro para lo que se pierde
    // En alfil da lo mismo porque se captura, pero enseñarlo confundiría.
    expect(explainMove(fen, 'h2h3', a(0, 'b1a3 g8g7 a3c2 g7g6'), a(300, 'c2b1b a1b1 g8g7 b1b5 g7g6'))).toBeNull();
  });

  it('no se fía del recuento si Stockfish ve una pérdida mucho menor', () => {
    const FEN2 = '6k1/5ppp/8/r7/8/8/B4PPP/4R1K1 w - - 0 30';
    expect(explainMove(FEN2, 'e1e5', a(300, 'a2c4 g7g6 g2g3'), a(-150, 'a5e5 g2g3 g7g6'))).toBeNull();
  });

  it('con cambios de piezas menores, no nombra cuál se pierde', () => {
    const fen = '5r1k/pp4p1/2b1B3/6P1/6nP/2N1B3/PPP1K3/8 b - - 2 32';
    const e = explainMove(fen, 'c6b5', a(400, 'g4e3 e2e3 b7b5 a2a3 a7a6'), a(620, 'c3b5 g4e3 e2e3 g7g6 b5a7'));
    expect(e).toMatchObject({ kind: 'losesMaterial', loss: { type: 'minor' } });
    expect(explainText(e!, fen, 'c6b5', 'es')).toBe('Pierdes una pieza: 33.Cxb5 Cxe3 34.Rxe3');
  });

  it('si la pieza que captura se puede recapturar, no dice que se pierde entera', () => {
    // El alfil de c1 recaptura en a3, aunque la línea de Stockfish no lo haga enseguida.
    const fen = 'r2qr1k1/1p2bppp/n1p1b3/p2n4/P1B5/R4N1P/1Q1N1PP1/2B1K2R w K - 4 20';
    const e = explainMove(fen, 'b2c2', a(0, 'e1g1 h7h6 f1e1 g7g6'), a(400, 'e7a3 e1g1 h7h6 f1e1 g7g6'));
    expect(e).toBeNull();
  });

  it('una pieza que se entrega después no es culpa de la jugada', () => {
    const fen = '4r3/5k1p/2pp4/pp2r2P/2PK1N1R/5P2/1P4P1/2n5 w - - 0 35';
    const e = explainMove(fen, 'b2b4', a(0, 'd4c3 h7h6 g2g3 f7g7'), a(400, 'a5b4 c4b5 e5c5 f4e6 e8e6 h4h1 h7h6 h1h2'));
    expect(e).toBeNull();
    // Aunque no la capturen enseguida: el caballo va a g5 y cae dos jugadas después.
    const knight = 'r1b2kr1/2b2p2/1pp2p2/p1p5/2P1B2p/PP2PNPq/2Q2P2/R3R1K1 w - - 0 23';
    const later = a(510, 'h4g3 f3g5 h3h2 g1f1 g8g5 f2g3 g5g3 e1e2 f8g7');
    expect(explainMove(knight, 'a3a4', a(0, 'e1e2 f8g7 e2e1 g7f8'), later)).toBeNull();
    // También si después se recaptura: el alfil va a e3 y se cambia por un peón.
    const bishop = 'r3kbnr/pp4p1/2q1p2p/7b/Q1ppp1P1/8/PPPB1P1P/R4K1R w kq - 3 18';
    const after = a(400, 'h5f7 d2e3 d4e3 f2e3 g8f6 h2h3 a7a6');
    expect(explainMove(bishop, 'a4a5', a(0, 'h2h3 a7a6 h1g1 b7b6'), after)).toBeNull();
  });

  it('un mate muy largo que se escapa no se menciona', () => {
    expect(explainMove(FEN, 'g2g3', a('#8', 'a2c4'), a(0, 'a5a2'))).toBeNull();
  });

  it('el rival corona', () => {
    const fen = '8/8/8/8/8/6k1/p7/2R3K1 w - - 0 60';
    const e = explainMove(fen, 'c1c8', a(0, 'c1a1 g3f3 g1h2'), a(800, 'a2a1q c8c1 a1c1'));
    expect(e).toBeNull(); // la línea acaba en captura: no hay punto tranquilo
    const e2 = explainMove(fen, 'c1c8', a(0, 'c1a1 g3f3 g1h2'), a(800, 'g3f3 c8c1 a2a1q g1h2 a1a7 h2h3'));
    expect(e2).toMatchObject({ kind: 'allowsPromotion', line: ['g3f3', 'c8c1', 'a2a1q'] });
    expect(explainText(e2!, fen, 'c1c8', 'es')).toBe('El rival corona un peón: 60...Rf3 61.Tc1 a1=D');
  });
});

describe('confirmExplanation', () => {
  const engineWith = (pv: string) => ({ analyze: async () => a(0, pv) }) as unknown as Engine;

  it('no confirma una pérdida que se recupera tras la línea', async () => {
    // Cf2+ entrega un caballo, pero después Ab6 clava la dama y la gana.
    const fen = 'r1bqr1k1/pp3ppp/8/b1Qp4/4n1n1/2P2P2/PP2N2P/RN1K1BBR b - - 3 16';
    const e: Explanation = { kind: 'losesMaterial', loss: { type: 'piece', piece: 'n' }, line: ['g1f2'] };
    const recovers = engineWith('a5b6 c5b6 a7b6 f3g4 c8g4 h2h3 g4h5 f2g3');
    expect(await confirmExplanation(recovers, fen, 'e4f2', e, {})).toBe(false);
    const stays = engineWith('g4f2 d1c1 h7h6 h2h3');
    expect(await confirmExplanation(stays, fen, 'e4f2', e, {})).toBe(false); // otra forma de recuperar el alfil
    expect(await confirmExplanation(engineWith('h7h6 c5b4 g7g6 h2h3'), fen, 'e4f2', e, {})).toBe(true);
  });

  it('los mates no necesitan confirmarse', async () => {
    const never = { analyze: () => Promise.reject(new Error('no debería analizar')) } as unknown as Engine;
    expect(await confirmExplanation(never, '', '', { kind: 'allowsMate', mateIn: 1, line: ['d8h4'] }, {})).toBe(true);
  });
});
