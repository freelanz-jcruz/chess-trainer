import { describe, expect, it } from 'vitest';
import type { Analysis, AnalyzeOptions, Engine } from '@/lib/engine/engine';
import { fenAt, gameEnd, normalizeGame, replay, toPgn, type SavedGame } from '@/lib/play/game';
import { chooseMove, clampLevel } from '@/lib/play/levels';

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
