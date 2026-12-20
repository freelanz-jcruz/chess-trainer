/**
 * Análisis de las partidas famosas, en una sola pasada por partida:
 *
 *   npm run games -- --new <id> "1.e4 e5 2.Nf3 …"   partida nueva (PGN, en notación inglesa), antes de comentarla
 *   npm run games                                   partidas registradas cuyas jugadas han cambiado (--all: todas)
 *
 * Deja dos ficheros por partida:
 * - content/games/analysis/<id>.json: la valoración tras cada jugada, que muestra el visor sin cargar el motor.
 * - tools/.cache/games/<id>.md (fuera de git): las dos mejores jugadas en cada posición, para escribir los
 *   comentarios. Al registrar luego la partida, no hay que volver a analizarla.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chess } from 'chess.js';
import { replay, type GamePly } from '../lib/chess/famous-game';
import { famousGames } from '../lib/content/load';
import type { GameEval } from '../lib/content/schemas';
import { terminalScore, type Engine } from '../lib/engine/engine';
import type { Score } from '../lib/engine/uci';
import { createNodeEngine } from '../lib/engine/node';

const DEPTH = 20;
const ROOT = join(import.meta.dirname, '..');
const DIR = join(ROOT, 'content', 'games', 'analysis');
const REPORTS = join(ROOT, 'tools', '.cache', 'games');

/** El motor puntúa para el bando que mueve; aquí, siempre para las blancas. `|| 0` evita el -0. */
function forWhite(score: Score, whiteToMove: boolean): GameEval {
  const sign = whiteToMove ? 1 : -1;
  return score.type === 'mate' ? { mate: sign * score.value || 0 } : { pawns: (sign * score.value) / 100 || 0 };
}

const show = (e: GameEval) => ('mate' in e ? `mate ${e.mate}` : `${e.pawns > 0 ? '+' : ''}${e.pawns.toFixed(2)}`);

/** Variante del motor (UCI) en SAN, hasta 8 medias jugadas. */
function pvToSan(fen: string, pv: string[]): string {
  const c = new Chess(fen);
  return pv
    .slice(0, 8)
    .map((u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san)
    .join(' ');
}

async function analyzeGame(engine: Engine, id: string, line: GamePly[]) {
  const started = Date.now();
  const evals: GameEval[] = [];
  const report = [`# ${id}`, '', 'Valoraciones para las blancas. «Antes»: las mejores jugadas en esa posición.', ''];
  // Cada posición se analiza una vez: es «después» de una jugada y «antes» de la siguiente.
  const positions = [line[0].fenBefore, ...line.map((p) => p.fenAfter)];
  for (const [i, fen] of positions.entries()) {
    const white = fen.split(' ')[1] === 'w';
    const end = terminalScore(fen);
    const a = end ? null : await engine.analyze(fen, { depth: DEPTH, multiPv: 2 });
    const value = forWhite(end ?? a!.score, white);
    if (i > 0) {
      evals.push(value);
      report.push(`  - Después: ${show(value)}`);
    }
    const next = line[i];
    if (!next) break;
    report.push(`- **${Math.floor(next.ply / 2) + 1}${white ? '.' : '...'}${next.san}** (${new Chess(fen).moves().length} legales)`);
    for (const l of a?.lines ?? []) report.push(`  - Antes: ${show(forWhite(l.score, white))} · ${pvToSan(fen, l.pv)}`);
  }
  const moves = line.map((p) => p.san);
  mkdirSync(DIR, { recursive: true });
  mkdirSync(REPORTS, { recursive: true });
  writeFileSync(join(DIR, `${id}.json`), `${JSON.stringify({ depth: DEPTH, moves, evals }, null, 2)}\n`);
  writeFileSync(join(REPORTS, `${id}.md`), `${report.join('\n')}\n`);
  console.log(`${id}: ${moves.length} medias jugadas en ${Math.round((Date.now() - started) / 1000)} s · tools/.cache/games/${id}.md`);
}

async function main() {
  const argv = process.argv.slice(2);
  const at = argv.indexOf('--new');
  const jobs: { id: string; line: GamePly[] }[] = [];
  if (at >= 0) {
    const [id, pgn] = argv.slice(at + 1);
    if (!/^[a-z0-9-]+$/.test(id ?? '') || !pgn) throw new Error('Uso: npm run games -- --new <id> "1.e4 e5 …"');
    if (famousGames.some((f) => f.game.id === id)) throw new Error(`${id} ya está registrada: usa npm run games`);
    const chess = new Chess();
    chess.loadPgn(pgn);
    if (!chess.history().length) throw new Error('No hay ninguna jugada que analizar');
    jobs.push({ id, line: replay(chess.history()) });
  } else {
    for (const { game, analysis } of famousGames) {
      const moves = game.steps.map((s) => s.san);
      const current = analysis.evals.length === moves.length && analysis.moves.join() === moves.join();
      if (current && !argv.includes('--all')) console.log(`${game.id}: al día`);
      else jobs.push({ id: game.id, line: replay(moves) });
    }
  }
  if (jobs.length) {
    const engine = createNodeEngine();
    for (const j of jobs) await analyzeGame(engine, j.id, j.line);
    engine.terminate();
  }
  process.exit(0);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
