'use client';
import { ChevronLeft, ChevronRight, ChevronsLeft, CornerUpLeft, GitBranch } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import Board from './board/Board';
import Callout from './Callout';
import MoveList from './MoveList';
import PanelExtras from './PanelExtras';
import { Controls, Note, Panel, Statement, Trainer } from './Trainer';
import { Button } from '@/components/ui/button';
import { gameLine, variationLine } from '@/lib/chess/famous-game';
import { uciToSquares } from '@/lib/chess/game';
import { START_FEN } from '@/lib/chess/opening-line';
import type { FamousGame, GameEval } from '@/lib/content/schemas';
import { useHref, useSan, useT } from '@/lib/i18n/react';
import { useProgress } from '@/lib/progress/store';

const numberFor = (ply: number) => `${Math.floor(ply / 2) + 1}${ply % 2 === 0 ? '.' : '...'}`;

/** Partida famosa jugada a jugada: nota, flechas, valoración precalculada y variantes «¿y si…?». */
export default function GameViewer({ game, evals }: { game: FamousGame; evals: GameEval[] }) {
  const t = useT();
  const tg = t.games;
  const href = useHref();
  const { san, moveList } = useSan();
  const { progress } = useProgress();
  const line = useMemo(() => gameLine(game), [game]);
  const [index, setIndex] = useState(-1); // -1 = posición inicial
  /** Jugada de la variante abierta (-1 = la posición de la que parte); null = en la partida. */
  const [side, setSide] = useState<number | null>(null);

  const step = index >= 0 ? game.steps[index] : null;
  const variation = step?.variation;
  const sideLine = useMemo(() => variationLine(game, line, index), [game, line, index]);
  const inSide = side !== null && !!variation;

  const goTo = (i: number) => {
    setSide(null);
    setIndex(i);
  };
  const last = inSide ? sideLine.length - 1 : line.length - 1;
  const current = inSide ? side : index;
  const move = (d: 1 | -1) => {
    const next = Math.max(-1, Math.min(last, current + d));
    if (inSide) setSide(next);
    else setIndex(next);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') move(1);
      if (e.key === 'ArrowLeft') move(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const ply = inSide ? sideLine[side] : line[index];
  const fen = ply ? ply.fenAfter : inSide ? line[index].fenBefore : START_FEN;
  const ev = !inSide && index >= 0 ? evals[index] : undefined;
  const evalText =
    ev && ('pawns' in ev ? tg.evaluation(ev.pawns) : ev.mate === 0 ? tg.checkmate : tg.mateIn(ev.mate > 0, Math.abs(ev.mate)));

  return (
    <Trainer>
      <Board
        fen={fen}
        orientation="white"
        movable={null}
        lastMove={ply ? uciToSquares(ply.uci) : null}
        arrows={inSide ? [] : step?.arrows?.map(([from, to]) => ({ from, to }))}
        coordinates={progress.settings.showCoordinates}
      />
      <Panel>
        <Statement>
          {/* Alto mínimo en móvil: el texto va encima del tablero y, sin él, el tablero saltaría en cada jugada. */}
          <Callout aria-live="polite" className="min-h-[9.25rem]">
            {inSide ? (
              <>
                <strong>{variation.name}</strong>
                <p className="my-1">{moveList(variation.moves, index)}</p>
                {side === last && <p className="m-0">{variation.note}</p>}
              </>
            ) : step ? (
              <>
                <strong>
                  {numberFor(index)}
                  {san(step.san)}
                  {step.mark}
                </strong>{' '}
                {step.note}
                {evalText && (
                  <Note className="mt-1.5" title={ev && 'pawns' in ev ? tg.evaluationHelp : undefined}>
                    {evalText}
                  </Note>
                )}
              </>
            ) : (
              tg.start(game.summary)
            )}
          </Callout>
        </Statement>
        <Controls>
          <Button
            variant="outline"
            size="icon"
            className="size-10"
            onClick={() => goTo(-1)}
            disabled={index < 0}
            aria-label={t.walkthrough.toStart}
          >
            <ChevronsLeft />
          </Button>
          <Button variant="outline" onClick={() => move(-1)} disabled={current < 0}>
            <ChevronLeft /> {t.common.previous}
          </Button>
          <Button onClick={() => move(1)} disabled={current === last}>
            {t.common.next} <ChevronRight />
          </Button>
        </Controls>
        {variation && (
          <Button variant="outline" className="w-fit" onClick={() => setSide(inSide ? null : 0)}>
            {inSide ? (
              <>
                <CornerUpLeft /> {tg.backToGame}
              </>
            ) : (
              <>
                <GitBranch /> {variation.name}
              </>
            )}
          </Button>
        )}
        <PanelExtras
          title={tg.moves}
          label={t.walkthrough.movesProgress(index + 1, line.length)}
          description={t.walkthrough.tapMove}
        >
          <MoveList sans={line.map((p) => p.san)} current={index} onSelect={goTo} />
          <Note>{tg.evaluationHelp}</Note>
        </PanelExtras>
        {!inSide && index === line.length - 1 && (
          <p className="flex flex-wrap items-center gap-2.5">
            {tg.seenAll(tg.result(game.result))}
            <Button asChild variant="outline">
              <Link href={href({ name: 'games' })}>{tg.otherGames}</Link>
            </Button>
          </p>
        )}
      </Panel>
    </Trainer>
  );
}
