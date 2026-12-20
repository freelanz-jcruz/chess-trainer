/**
 * Muestra de explicaciones de errores para revisarlas a mano (fase 8d, PLAN §12.5).
 *   npm run explain                     100 frases en tools/.cache/explain-sample.md
 *   npm run explain -- --count 40 --seed 7 --depth 14
 *
 * Los errores salen, a partes iguales, de los problemas (la jugada del rival que los provoca) y de partidas
 * entre los dos niveles más flojos de «Jugar». Cada frase se repite con un análisis más profundo y se marca
 * si cambia. Además se repite a fondo la comprobación que hace la app (confirmExplanation, que el
 * material no se recupere tras la línea): las que no se sostienen (✗) son las que hay que mirar primero.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeChess, playUci } from '../lib/chess/game';
import { formatSan } from '../lib/chess/notation';
import type { AnalyzeOptions } from '../lib/engine/engine';
import { assessMove } from '../lib/engine/evaluate';
import { scoreForMover } from '../lib/engine/evaluate-move';
import { confirmExplanation, explainMove, type Explanation } from '../lib/engine/explain';
import { createNodeEngine } from '../lib/engine/node';
import { explainText } from '../lib/i18n/explain';
import { chooseMove } from '../lib/play/levels';

const argv = process.argv.slice(2);
const option = (name: string, fallback: number) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? Number(argv[i + 1]) : fallback;
};
const COUNT = option('count', 100);
const SEED = option('seed', 1);
const DEPTH = option('depth', 14);
/** El análisis de comprobación: más profundo, con un tope por posición para que la muestra no se eternice. */
const DEEPER: AnalyzeOptions = { depth: DEPTH + 6, movetime: 3000 };
const MAX_PLIES = 80;

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, 'tools', '.cache', 'explain-sample.md');

/** Generador reproducible (mulberry32). */
let state = SEED;
function random(): number {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

type Case = { fen: string; uci: string };
type Sample = Case & { from: string; loss: number | null; e: Explanation; best: string | null; changed: string | null; refuted: boolean };

const engine = createNodeEngine();

async function explain({ fen, uci }: Case, opts: AnalyzeOptions) {
  const before = await engine.analyze(fen, opts);
  if (before.bestMove === uci) return null;
  const after = await engine.analyze(playUci(fen, uci)!.fenAfter, opts);
  const { verdict, loss } = assessMove(before.score, scoreForMover(after));
  const e = explainMove(fen, uci, before, after);
  return { verdict, loss, e: e && (await confirmExplanation(engine, fen, uci, e, opts)) ? e : null, best: before.bestMove };
}

async function* fromPuzzles(): AsyncGenerator<Case> {
  const { puzzles } = JSON.parse(readFileSync(join(ROOT, 'content', 'puzzles', 'puzzles.json'), 'utf8')) as {
    puzzles: { fen: string; opponentMove: string }[];
  };
  while (true) {
    const p = puzzles[Math.floor(random() * puzzles.length)];
    yield { fen: p.fen, uci: p.opponentMove };
  }
}

async function* fromGames(): AsyncGenerator<Case> {
  while (true) {
    const chess = makeChess('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    for (let ply = 0; ply < MAX_PLIES && !chess.isGameOver(); ply++) {
      const fen = chess.fen();
      const uci = await chooseMove(engine, fen, 1 + (ply % 2), random);
      if (!uci) break;
      yield { fen, uci };
      chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    }
  }
}

async function collect(from: string, source: AsyncGenerator<Case>, count: number) {
  const samples: Sample[] = [];
  const seen = new Set<string>();
  const total = { blunder: [0, 0], mistake: [0, 0] };
  for await (const c of source) {
    if (samples.length >= count) break;
    const key = `${c.fen} ${c.uci}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const r = await explain(c, { depth: DEPTH });
    if (r?.verdict !== 'blunder' && r?.verdict !== 'mistake') continue;
    total[r.verdict][1]++;
    if (!r.e) continue;
    total[r.verdict][0]++;
    const text = explainText(r.e, c.fen, c.uci, 'es');
    const deep = await explain(c, DEEPER);
    const deepText = deep?.e ? explainText(deep.e, c.fen, c.uci, 'es') : 'sin explicación';
    samples.push({ ...c, from, loss: r.loss, e: r.e, best: r.best, changed: deepText === text ? null : deepText, refuted: !(await confirmExplanation(engine, c.fen, c.uci, r.e, DEEPER)) });
    if (samples.length % 10 === 0) console.log(`  ${from}: ${samples.length} de ${count}`);
  }
  console.log(`${from}: explicados ${total.blunder.join(' de ')} errores graves y ${total.mistake.join(' de ')} errores`);
  return samples;
}

function entry(s: Sample, i: number): string {
  const n = s.fen.split(' ');
  const move = (uci: string) => `${n[5]}.${n[1] === 'b' ? '..' : ''}${formatSan(playUci(s.fen, uci)!.san, 'es')}`;
  return [
    `### ${i + 1}. ${move(s.uci)} · ${explainText(s.e, s.fen, s.uci, 'es')}`,
    `- Inglés: ${explainText(s.e, s.fen, s.uci, 'en')}`,
    `- Mejor: ${s.best ? move(s.best) : '—'}${s.loss === null ? '' : ` · pierde ${s.loss.toFixed(1)}`} · ${s.from}`,
    ...(s.refuted ? ['- ✗ No se sostiene con más profundidad'] : []),
    ...(s.changed ? [`- ⚠ Con más profundidad: ${s.changed}`] : []),
    `- [Ver la posición de antes](https://lichess.org/analysis/standard/${s.fen.replaceAll(' ', '_')}) · \`${s.fen}\``,
  ].join('\n');
}

async function main() {
  const half = Math.ceil(COUNT / 2);
  const samples = [...(await collect('problema', fromPuzzles(), half)), ...(await collect('partida', fromGames(), COUNT - half))];
  mkdirSync(join(ROOT, 'tools', '.cache'), { recursive: true });
  writeFileSync(
    OUT,
    `# Explicaciones de errores para revisar\n\n${samples.length} frases (semilla ${SEED}, profundidad ${DEPTH}; comprobadas a ${DEEPER.depth}).\n\n${samples.map(entry).join('\n\n')}\n`,
  );
  console.log(`${samples.filter((s) => s.changed).length} cambian con más profundidad; ${samples.filter((s) => s.refuted).length} no se sostienen. Escritas en tools/.cache/explain-sample.md`);
  process.exit(0);
}

void main();
