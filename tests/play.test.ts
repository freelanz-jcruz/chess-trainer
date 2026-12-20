import { describe, expect, it } from 'vitest';
import type { Analysis, AnalyzeOptions, Engine } from '@/lib/engine/engine';
import { continueFrom, fenAt, gameEnd, guessColor, normalizeGame, parsePgn, replay, toPgn, type SavedGame } from '@/lib/play/game';
import { chooseMove, clampLevel } from '@/lib/play/levels';
import { countVerdicts, positions, reviewGame } from '@/lib/play/review';

const game = (moves: string[], extra: Partial<SavedGame> = {}): SavedGame => ({ color: 'white', level: 1, moves, date: '2026-11-28', ...extra });
const NAMES = { you: 'Tú', engine: 'Stockfish (nivel 1)', event: 'Partida libre', site: 'ajedreztutor.com' };

describe('final de la partida', () => {
  it('mate del loco', () => {
    const moves = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
    expect(gameEnd(replay(moves), game(moves))).toEqual({ result: '0-1', reason: 'checkmate', winner: 'black' });
  });
  it('triple repetición', () => {
    const moves = ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8'];
    expect(gameEnd(replay(moves), game(moves))?.reason).toBe('repetition');
  });
  it('abandono: gana el rival', () => {
    expect(gameEnd(replay(['e2e4']), game(['e2e4'], { color: 'black', resigned: true }))).toEqual({
      result: '1-0',
      reason: 'resign',
      winner: 'white',
    });
  });
  it('sigue en juego', () => {
    expect(gameEnd(replay(['e2e4', 'e7e5']), game([]))).toBeNull();
  });
  it('una jugada ilegal corta la reconstrucción', () => {
    expect(replay(['e2e4', 'e2e4']).history()).toEqual(['e4']);
    expect(fenAt(['e2e4', 'e7e5'], 1)).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
  });
});

describe('PGN', () => {
  it('con nombres, fecha y resultado', () => {
    const pgn = toPgn(game(['f2f3', 'e7e5', 'g2g4', 'd8h4']), NAMES);
    expect(pgn).toContain('[White "Tú"]');
    expect(pgn).toContain('[Black "Stockfish (nivel 1)"]');
    expect(pgn).toContain('[Date "2026.11.28"]');
    expect(pgn).toContain('[Result "0-1"]');
    expect(pgn).toMatch(/1\. f3 e5 2\. g4 Qh4# 0-1$/);
  });
  it('partida en curso: resultado *', () => {
    expect(toPgn(game(['e2e4']), NAMES)).toContain('[Result "*"]');
  });
});

describe('partida guardada', () => {
  it('valida el formato', () => {
    expect(normalizeGame(game(['e2e4']))).toEqual(game(['e2e4']));
    expect(normalizeGame({ color: 'red', level: 1, moves: [] })).toBeNull();
    expect(normalizeGame({ color: 'white', level: 1, moves: [3] })).toBeNull();
    expect(normalizeGame(null)).toBeNull();
  });
  it('nivel fuera de rango', () => {
    expect(clampLevel(0)).toBe(1);
    expect(clampLevel(99)).toBe(8);
    expect(clampLevel('3')).toBe(1);
  });
});

describe('elección de jugada del rival', () => {
  const cp = (value: number) => ({ type: 'cp', value }) as const;
  // Motor falso: devuelve siempre las mismas líneas y apunta las opciones que recibe.
  function fakeEngine(lines: { move: string; score: Analysis['score'] }[]) {
    const calls: AnalyzeOptions[] = [];
    const engine = {
      analyze: async (_fen: string, opts: AnalyzeOptions): Promise<Analysis> => {
        calls.push(opts);
        return { bestMove: lines[0].move, score: lines[0].score, pv: [], depth: 1, lines: lines.map((l) => ({ ...l, pv: [] })) };
      },
    } as unknown as Engine;
    return { engine, calls };
  }
  const LINES = [
    { move: 'a', score: cp(100) },
    { move: 'b', score: cp(50) },
    { move: 'c', score: cp(-900) }, // regala la dama: fuera del margen del nivel 2
  ];

  it('niveles bajos: varias candidatas y nunca una que pierda demasiado', async () => {
    const { engine, calls } = fakeEngine(LINES);
    expect(await chooseMove(engine, '', 2, () => 0.99)).toBe('b');
    expect(calls[0]).toMatchObject({ multiPv: 6, depth: 6 });
  });
  it('a veces juega la mejor', async () => {
    const { engine } = fakeEngine(LINES);
    expect(await chooseMove(engine, '', 2, () => 0)).toBe('a');
  });
  it('no deja escapar un mate en una', async () => {
    const { engine } = fakeEngine([{ move: 'm', score: { type: 'mate', value: 1 } }, ...LINES]);
    expect(await chooseMove(engine, '', 1, () => 0.99)).toBe('m');
  });
  it('niveles altos: fuerza limitada del motor', async () => {
    const { engine, calls } = fakeEngine(LINES);
    expect(await chooseMove(engine, '', 6, () => 0.99)).toBe('a');
    expect(calls[0]).toMatchObject({ elo: 1700 });
  });
});

describe('revisión de la partida', () => {
  const cp = (value: number) => ({ type: 'cp', value }) as const;
  // Motor falso: puntuación y mejor jugada según la posición (las que no aparecen valen 0).
  function engineFor(table: Record<string, { score: Analysis['score']; best: string }>) {
    return {
      analyze: async (fen: string): Promise<Analysis> => {
        const row = table[fen] ?? { score: cp(0), best: null };
        return { bestMove: row.best, score: row.score, pv: [], depth: 1 };
      },
    } as unknown as Engine;
  }

  it('valora solo las jugadas propias: la de Stockfish es correcta y el resto según lo que pierde', async () => {
    const moves = ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5f7'];
    const fens = positions(moves);
    const engine = engineFor({
      [fens[0]]: { score: cp(30), best: 'e2e4' },
      [fens[2]]: { score: cp(40), best: 'g1f3' }, // Dh5 en lugar de Cf3
      [fens[3]]: { score: cp(-20), best: 'g8f6' }, // tras Dh5 (punto de vista de las negras): +0,2 para blancas
      [fens[4]]: { score: cp(50), best: 'f1c4' }, // Dxf7+ en lugar de Ac4
      [fens[5]]: { score: cp(500), best: 'e8f7' }, // tras Dxf7+: −5 para blancas
    });
    const progress: number[] = [];
    const review = await reviewGame(engine, game(moves), { onProgress: (done) => progress.push(done) });
    expect(review?.map((r) => [r.ply, r.verdict])).toEqual([
      [0, 'correct'],
      [2, 'good'],
      [4, 'blunder'],
    ]);
    expect(review?.[2].best).toBe('f1c4');
    expect(progress).toEqual([1, 2, 3, 4, 5, 6]);
    expect(countVerdicts(review!)).toMatchObject({ correct: 1, good: 1, blunder: 1 });
  });

  it('con negras, sus jugadas son las impares', async () => {
    const review = await reviewGame(engineFor({}), game(['e2e4', 'e7e5', 'g1f3'], { color: 'black' }));
    expect(review?.map((r) => r.ply)).toEqual([1]);
  });

  it('se puede cancelar', async () => {
    expect(await reviewGame(engineFor({}), game(['e2e4']), { cancelled: () => true })).toBeNull();
  });

  it('la revisión guardada se valida', () => {
    expect(normalizeGame(game([], { review: [{ ply: 0, verdict: 'good', loss: 0.1, best: 'e2e4' }] }))?.review).toHaveLength(1);
    expect(normalizeGame({ ...game([]), review: [{ ply: 0, verdict: 'meh' }] })?.review).toBeUndefined();
  });

  it('explica los errores con la respuesta del rival', async () => {
    const moves = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
    const fens = positions(moves);
    const engine = {
      analyze: async (fen: string): Promise<Analysis> =>
        fen === fens[3]
          ? { bestMove: 'd8h4', score: { type: 'mate', value: 1 }, pv: ['d8h4'], depth: 1 }
          : { bestMove: 'e2e4', score: cp(0), pv: ['e2e4'], depth: 1 },
    } as unknown as Engine;
    const review = await reviewGame(engine, game(moves));
    expect(review?.map((r) => r.explanation)).toEqual([undefined, { kind: 'allowsMate', mateIn: 1, line: ['d8h4'] }]);
    expect(normalizeGame(game(moves, { review: review! }))?.review).toEqual(review);
  });

  it('una explicación guardada que no se entiende se quita sin perder la revisión', () => {
    const moves = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
    const saved = (explanation: unknown) =>
      normalizeGame({ ...game(moves), review: [{ ply: 2, verdict: 'blunder', loss: null, best: 'e2e4', explanation }] })?.review;
    const clean = [{ ply: 2, verdict: 'blunder', loss: null, best: 'e2e4' }];
    expect(saved({ kind: 'otra' })).toEqual(clean);
    expect(saved({ kind: 'allowsMate', mateIn: 1, line: ['d8h5', 'a1a8'] })).toEqual(clean); // jugada ilegal
    expect(saved({ kind: 'losesMaterial', loss: { type: 'piece', piece: 'x' }, line: ['d8h4'] })).toEqual(clean);
  });
});

describe('cargar un PGN', () => {
  it('lee jugadas, jugadores, fecha y resultado; ignora comentarios y variantes', () => {
    const r = parsePgn('[White "Ana"]\n[Black "Tú"]\n[Date "2026.11.20"]\n[Result "0-1"]\n\n1. e4 {buena} e5 (1... c5) 2. Nf3 $1 Nc6 0-1');
    expect(r).toEqual({ ok: true, game: { moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'], white: 'Ana', black: 'Tú', result: '0-1', date: '2026-11-20' } });
    if (r.ok) expect(guessColor(r.game, ['Tú', 'You'])).toBe('black');
  });
  it('sin terminar y sin nombres', () => {
    const r = parsePgn('1. d4 d5 *');
    expect(r.ok && r.game).toMatchObject({ white: '', black: '' });
    expect(r.ok && r.game.result).toBeUndefined();
    if (r.ok) expect(guessColor(r.game, ['Tú'])).toBeNull();
  });
  it('errores', () => {
    expect(parsePgn('hola')).toEqual({ ok: false, error: 'invalid' });
    expect(parsePgn('1. e4 e4')).toEqual({ ok: false, error: 'invalid' });
    expect(parsePgn('[SetUp "1"]\n[FEN "8/8/8/8/8/8/4K3/k7 w - - 0 1"]\n\n1. Kd2 *')).toEqual({ ok: false, error: 'customStart' });
    expect(parsePgn('[White "Ana"]\n\n*')).toEqual({ ok: false, error: 'empty' });
  });
  it('el resultado del PGN termina la partida si el tablero no lo hace', () => {
    const moves = ['e2e4', 'e7e5'];
    const imported = { white: 'Ana', black: 'Tú', result: '1-0' as const };
    expect(gameEnd(replay(moves), game(moves, { color: 'black', imported }))).toEqual({ result: '1-0', reason: 'declared', winner: 'white' });
    expect(gameEnd(replay(moves), game(moves, { imported: { white: '', black: '' } }))).toBeNull();
  });
  it('al exportarla conserva los jugadores', () => {
    const pgn = toPgn(game(['e2e4'], { imported: { white: 'Ana', black: '' } }), NAMES);
    expect(pgn).toContain('[White "Ana"]');
    expect(pgn).toContain('[Black "Stockfish (nivel 1)"]');
  });
});

describe('continuar desde una posición', () => {
  it('recorta las jugadas y quita el final, la revisión y el resultado del PGN', () => {
    const moves = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
    const finished = game(moves, {
      resigned: true,
      review: [{ ply: 0, verdict: 'mistake', loss: 1, best: 'e2e4' }],
      imported: { white: 'Tú', black: 'Ana', result: '0-1' },
    });
    const next = continueFrom(finished, 2);
    expect(next).toEqual({ color: 'white', level: 1, moves: ['f2f3', 'e7e5'], date: '2026-11-28', imported: { white: 'Tú', black: 'Ana' } });
    expect(gameEnd(replay(next.moves), next)).toBeNull();
  });
  it('desde la posición inicial', () => {
    expect(continueFrom(game(['e2e4']), 0).moves).toEqual([]);
  });
});

describe('modo entrenamiento', () => {
  it('se guarda con la partida y se conserva al continuar', () => {
    expect(normalizeGame(game([], { training: true }))?.training).toBe(true);
    expect(normalizeGame({ ...game([]), training: 'sí' })?.training).toBeUndefined();
    expect(continueFrom(game(['e2e4', 'e7e5'], { training: true }), 1).training).toBe(true);
  });
});
