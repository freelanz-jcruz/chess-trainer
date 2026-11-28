'use client';
import { ChartNoAxesColumn, Copy, Download, Flag, Play, RotateCcw, Undo2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import Board, { type Arrow } from '@/components/board/Board';
import Callout, { TONE_TEXT } from '@/components/Callout';
import Feedback from '@/components/Feedback';
import MoveList, { ERROR_SYMBOL } from '@/components/MoveList';
import PanelExtras from '@/components/PanelExtras';
import ResultDialog, { useRevealResult } from '@/components/ResultDialog';
import { Controls, Note, Panel, Statement, Trainer } from '@/components/Trainer';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { playUci, toUci, uciToSquares, type Color } from '@/lib/chess/game';
import { getEngine } from '@/lib/engine/browser';
import { useSan, useT } from '@/lib/i18n/react';
import { fenAt, gameEnd, replay, toPgn, type GameEnd, type SavedGame } from '@/lib/play/game';
import { chooseMove, LEVEL_COUNT, levelElo } from '@/lib/play/levels';
import { countVerdicts, isError, reviewGame, type MoveReview } from '@/lib/play/review';
import type { Verdict } from '@/lib/engine/evaluate';
import { localDay } from '@/lib/progress/review';
import { PLAY_COLORS, useProgress, type PlayColor } from '@/lib/progress/store';
import { SITE_ORIGIN } from '@/lib/site';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
/** Tiempo mínimo antes de que responda el rival: una respuesta instantánea desconcierta. */
const MIN_REPLY_MS = 600;

type Outcome = 'win' | 'loss' | 'draw';
const outcomeOf = (end: GameEnd, color: Color): Outcome => (end.winner === null ? 'draw' : end.winner === color ? 'win' : 'loss');

/**
 * Partida libre contra Stockfish desde la posición inicial (fase 8a). La partida vive en el progreso
 * guardado (`progress.game`): cada jugada se guarda al momento y al volver se sigue donde se dejó.
 */
export default function PlayGame() {
  const { progress } = useProgress();
  // El progreso solo existe en el navegador: hasta leerlo no se sabe si hay una partida a medias.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return progress.game ? <GameView game={progress.game} /> : <Setup />;
}

/** Elección de color y nivel antes de empezar. */
function Setup() {
  const { progress, update } = useProgress();
  const t = useT();
  const tp = t.play;
  const { playColor, playLevel, showCoordinates } = progress.settings;
  const setSetting = <K extends 'playColor' | 'playLevel'>(key: K, value: (typeof progress.settings)[K]) =>
    update((p) => ({ ...p, settings: { ...p.settings, [key]: value } }));

  const start = () => {
    const color: Color = playColor === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : playColor;
    update((p) => ({ ...p, game: { color, level: playLevel, moves: [], date: localDay() } }));
  };

  return (
    <Trainer>
      <Board fen={START_FEN} orientation={playColor === 'black' ? 'black' : 'white'} movable={null} coordinates={showCoordinates} />
      <Panel>
        <Statement className="grid gap-1">
          <h2 className="m-0 text-xl">{tp.setupTitle}</h2>
          <p className="m-0 text-muted-foreground">{tp.setupIntro}</p>
        </Statement>
        <div className="grid gap-4">
          <fieldset className="m-0 grid gap-2 border-0 p-0">
            <legend className="mb-2 p-0 font-medium">{tp.color}</legend>
            <RadioGroup aria-label={tp.color} className="flex flex-wrap gap-x-4 gap-y-2" value={playColor} onValueChange={(v) => setSetting('playColor', v as PlayColor)}>
              {PLAY_COLORS.map((c) => (
                <Label key={c} className="cursor-pointer font-normal">
                  <RadioGroupItem value={c} />
                  {tp.colors[c]}
                </Label>
              ))}
            </RadioGroup>
          </fieldset>
          <div className="grid gap-2">
            <Label htmlFor="play-level" className="font-medium">
              {tp.level}
            </Label>
            <Select value={String(playLevel)} onValueChange={(v) => setSetting('playLevel', Number(v))}>
              <SelectTrigger id="play-level" className="w-full max-w-72">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: LEVEL_COUNT }, (_, i) => i + 1).map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {tp.levelOption(n, tp.levelNames[n - 1], levelElo(n))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Note className="m-0">{tp.levelHelp}</Note>
          </div>
          <Controls>
            <Button onClick={start}>
              <Play /> {tp.start}
            </Button>
          </Controls>
        </div>
      </Panel>
    </Trainer>
  );
}

/** Partida en curso o terminada. */
function GameView({ game }: { game: SavedGame }) {
  const { progress, update } = useProgress();
  const t = useT();
  const tp = t.play;
  const { san } = useSan();
  const chess = useMemo(() => replay(game.moves), [game.moves]);
  // Memorizado: el efecto que hace jugar al rival depende de él y no debe repetirse en cada render.
  const end = useMemo(() => gameEnd(chess, { color: game.color, resigned: game.resigned }), [chess, game.color, game.resigned]);
  const sans = useMemo(() => chess.history(), [chess]);
  const total = sans.length;
  const myLetter = game.color === 'white' ? 'w' : 'b';
  const myTurn = !end && chess.turn() === myLetter;

  // Jugada que se está mirando (null = la posición actual). Mirar una anterior no deshace nada.
  const [view, setView] = useState<number | null>(null);
  // Jugada propia que se está revisando (lista de errores): el tablero muestra la posición de antes.
  const [focus, setFocus] = useState<number | null>(null);
  const goTo = useCallback((v: number | null) => {
    setFocus(null);
    setView(v);
  }, []);
  const shown = view ?? total;
  /** Jugada con su número: «12. Cxe5» o «12... Cxe5». */
  const moveLabel = (ply: number) => `${Math.floor(ply / 2) + 1}.${ply % 2 ? '..' : ''}${san(sans[ply])}`;
  const fen = view === null ? chess.fen() : fenAt(game.moves, view);
  const lastMove = shown > 0 ? uciToSquares(game.moves[shown - 1]) : null;

  // Responde el rival cuando le toca. Si la partida cambia mientras piensa (abandono, otra partida),
  // su jugada se descarta: solo se añade si la partida sigue con las mismas jugadas.
  useEffect(() => {
    if (end || chess.turn() === myLetter) return;
    let stale = false;
    const fenNow = chess.fen();
    const n = game.moves.length;
    const started = Date.now();
    chooseMove(getEngine(), fenNow, game.level)
      .then((uci) => {
        if (!uci) return;
        setTimeout(
          () => {
            if (stale) return;
            update((p) =>
              p.game && p.game.moves.length === n && !p.game.resigned && p.game.date === game.date
                ? { ...p, game: { ...p.game, moves: [...p.game.moves, uci] } }
                : p,
            );
          },
          Math.max(0, MIN_REPLY_MS - (Date.now() - started)),
        );
      })
      .catch(() => {
        /* el motor no ha respondido: la partida queda a la espera hasta volver a abrirla */
      });
    return () => {
      stale = true;
    };
  }, [chess, end, myLetter, game.moves.length, game.level, game.date, update]);

  // Revisión de la partida terminada (fase 8b): a petición, porque analiza todas las posiciones.
  const [reviewPct, setReviewPct] = useState<number | null>(null);
  const reviewCancelled = useRef(false);
  const stopReview = useCallback(() => {
    reviewCancelled.current = true;
    getEngine().cancelAll();
    setReviewPct(null);
  }, []);
  const startReview = () => {
    reviewCancelled.current = false;
    setReviewPct(0);
    const { date, moves } = game;
    reviewGame(getEngine(), game, {
      onProgress: (done, totalPositions) => setReviewPct(Math.round((done / totalPositions) * 100)),
      cancelled: () => reviewCancelled.current,
    })
      .then((review) => {
        if (!review) return;
        update((p) => (p.game && p.game.date === date && p.game.moves.length === moves.length ? { ...p, game: { ...p.game, review } } : p));
        setReviewPct(null);
      })
      .catch(() => setReviewPct(null));
  };
  const reviews = useMemo(() => new Map((game.review ?? []).map((r) => [r.ply, r])), [game.review]);
  const marks = useMemo(() => new Map([...reviews].map(([ply, r]) => [ply, r.verdict])), [reviews]);
  const focused: MoveReview | undefined = focus !== null && view === focus ? reviews.get(focus) : undefined;
  const arrows: Arrow[] = focused
    ? [
        ...(focused.best && focused.best !== game.moves[focused.ply] ? [{ ...squares(focused.best), brush: 'green' as const }] : []),
        { ...squares(game.moves[focused.ply]), brush: focused.verdict === 'correct' ? ('green' as const) : ('red' as const) },
      ]
    : [];

  // Al salir de la página, el motor deja de pensar (y la revisión se cancela).
  useEffect(
    () => () => {
      reviewCancelled.current = true;
      getEngine().cancelAll();
    },
    [],
  );

  const onMove = useCallback(
    (from: string, to: string, promotion?: string) => {
      if (!myTurn || view !== null) return;
      const uci = toUci(fen, from, to, promotion);
      if (!playUci(fen, uci)) return;
      update((p) => (p.game ? { ...p, game: { ...p.game, moves: [...p.game.moves, uci] } } : p));
    },
    [myTurn, view, fen, update],
  );

  // Ventana de resultado en móvil, solo si la partida termina ahora (no al volver a una ya terminada).
  const [dialog, setDialog] = useState(false);
  const endedBefore = useRef(end !== null);
  useEffect(() => {
    if (end && !endedBefore.current) {
      setDialog(true);
      setView(null);
    }
    endedBefore.current = end !== null;
  }, [end]);
  const closeDialog = useCallback(() => setDialog(false), []);
  const resultRef = useRef<HTMLDivElement>(null);
  useRevealResult(resultRef, end !== null, dialog);

  const resign = () => {
    getEngine().cancelAll();
    update((p) => (p.game ? { ...p, game: { ...p.game, resigned: true } } : p));
  };
  const newGame = () => {
    stopReview();
    update((p) => {
      const rest = { ...p };
      delete rest.game;
      return rest;
    });
  };

  const levelName = tp.levelNames[game.level - 1] ?? '';
  const pgn = () =>
    toPgn(game, { you: tp.pgnNames.you, engine: tp.pgnNames.engine(game.level), event: tp.pgnNames.event, site: SITE_ORIGIN.replace(/^https?:\/\//, '') });
  const copyPgn = async () => {
    try {
      await navigator.clipboard.writeText(pgn());
      toast.success(tp.copied);
    } catch {
      toast.error(tp.copyFailed);
    }
  };
  const downloadPgn = () => {
    const url = URL.createObjectURL(new Blob([pgn()], { type: 'application/x-chess-pgn' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = tp.pgnFileName(game.date || localDay());
    a.click();
    URL.revokeObjectURL(url);
  };

  const outcome = end && outcomeOf(end, game.color);
  const endText = end && (end.reason === 'checkmate' ? tp.end.checkmate(end.winner === game.color) : tp.end[end.reason]);

  return (
    <Trainer>
      {dialog && end && outcome && (
        <ResultDialog
          tone={outcome === 'win' ? 'correct' : outcome === 'loss' ? 'mistake' : 'draw'}
          title={tp.resultTitle[outcome]}
          primary={{ label: tp.newGame, onClick: newGame }}
          secondary={{ label: t.common.close, onClick: closeDialog }}
          onDismiss={closeDialog}
        >
          {endText}
        </ResultDialog>
      )}
      <Board
        fen={fen}
        orientation={game.color}
        movable={myTurn && view === null ? game.color : null}
        lastMove={focused ? null : lastMove}
        arrows={arrows}
        coordinates={progress.settings.showCoordinates}
        onMove={onMove}
      />
      <Panel>
        <Statement className="grid gap-2">
          <Note className="m-0">{tp.info(game.color === 'white', game.level, levelName)}</Note>
          {end && outcome ? (
            <Callout ref={resultRef} tone={outcome === 'win' ? 'correct' : outcome === 'loss' ? 'mistake' : 'neutral'} role="status">
              <strong>{tp.resultTitle[outcome]}</strong> {endText}
            </Callout>
          ) : (
            <Callout role="status" className={myTurn ? undefined : 'text-muted-foreground'}>
              {myTurn ? (chess.inCheck() ? tp.yourTurnCheck : tp.yourTurn) : tp.thinking}
            </Callout>
          )}
        </Statement>
        {view !== null && (
          <div className="flex flex-wrap items-center gap-2">
            <Note className="m-0">{view === 0 ? tp.startPosition : tp.viewing(moveLabel(view - 1))}</Note>
            <Button variant="outline" size="sm" onClick={() => goTo(null)}>
              <Undo2 /> {tp.backToGame}
            </Button>
          </div>
        )}
        <Controls>
          {end ? (
            <Button onClick={newGame}>
              <RotateCcw /> {tp.newGame}
            </Button>
          ) : (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline">
                  <Flag /> {tp.resign}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{tp.resignTitle}</AlertDialogTitle>
                  <AlertDialogDescription>{tp.resignText}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{tp.keepPlaying}</AlertDialogCancel>
                  <AlertDialogAction onClick={resign}>{tp.resign}</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </Controls>
        {focused && (
          <Feedback
            state={{
              kind: 'verdict',
              verdict: focused.verdict,
              san: moveLabel(focused.ply),
              loss: focused.loss,
              reason: focused.reason,
              text: !focused.best || focused.best === game.moves[focused.ply] ? tp.review.wasBest : tp.review.bestWas(bestLabel(focused.best, fen, san)),
            }}
          />
        )}
        {end && (
          <GameReview
            reviews={game.review}
            pct={reviewPct}
            onStart={startReview}
            onCancel={stopReview}
            moveLabel={moveLabel}
            focus={focused?.ply ?? null}
            onFocus={(ply) => {
              setView(ply);
              setFocus(ply);
            }}
          />
        )}
        <PanelExtras title={tp.movesTitle} label={tp.movesLabel}>
          <div className="grid gap-1">
            <h2 className="m-0 text-base">{t.common.movesCount(Math.ceil(total / 2))}</h2>
            {total ? (
              <MoveList sans={sans} current={focused ? focused.ply : shown - 1} marks={marks} onSelect={(i) => goTo(i + 1 === total ? null : i + 1)} />
            ) : (
              <Note className="m-0">{tp.noMoves}</Note>
            )}
          </div>
          <div className="grid gap-2">
            <Controls>
              <Button variant="outline" size="sm" onClick={copyPgn} disabled={!total}>
                <Copy /> {tp.copyPgn}
              </Button>
              <Button variant="outline" size="sm" onClick={downloadPgn} disabled={!total}>
                <Download /> {tp.downloadPgn}
              </Button>
            </Controls>
            <Note className="m-0">{tp.pgnHelp}</Note>
          </div>
        </PanelExtras>
      </Panel>
    </Trainer>
  );
}

const squares = (uci: string) => {
  const [from, to] = uciToSquares(uci);
  return { from, to };
};

/** La mejor jugada en notación del idioma, con su número, a partir de la posición de antes (`fen`). */
function bestLabel(best: string, fen: string, san: (s: string) => string): string {
  const played = playUci(fen, best);
  if (!played) return best;
  const [, turn, , , , number] = fen.split(' ');
  return `${number}.${turn === 'b' ? '..' : ''}${san(played.san)}`;
}

const SUMMARY: readonly Verdict[] = ['correct', 'good', 'inaccuracy', 'mistake', 'blunder'];
const DOT: Record<Verdict, string> = { correct: 'bg-ok', good: 'bg-good', inaccuracy: 'bg-inacc', mistake: 'bg-mistake', blunder: 'bg-blunder' };

/** Revisión al terminar: botón para analizar, progreso, resumen y lista de errores (fase 8b). */
function GameReview({
  reviews,
  pct,
  onStart,
  onCancel,
  moveLabel,
  focus,
  onFocus,
}: {
  reviews?: MoveReview[];
  pct: number | null;
  onStart: () => void;
  onCancel: () => void;
  moveLabel: (ply: number) => string;
  focus: number | null;
  onFocus: (ply: number) => void;
}) {
  const t = useT();
  const tr = t.play.review;
  if (!reviews) {
    return (
      <section className="grid gap-2 rounded-lg border border-border bg-card p-3" aria-labelledby="game-review">
        <h2 id="game-review" className="m-0 text-base">
          {tr.title}
        </h2>
        {pct === null ? (
          <>
            <Note className="m-0">{tr.intro}</Note>
            <Button variant="outline" className="w-fit" onClick={onStart}>
              <ChartNoAxesColumn /> {tr.start}
            </Button>
          </>
        ) : (
          <>
            <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={tr.progress(pct)} className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Note className="m-0">{tr.progress(pct)}</Note>
              <Button variant="ghost" size="sm" onClick={onCancel}>
                <X /> {tr.cancel}
              </Button>
            </div>
          </>
        )}
      </section>
    );
  }
  const counts = countVerdicts(reviews);
  const errors = reviews.filter((r) => isError(r.verdict));
  return (
    <section className="grid gap-3 rounded-lg border border-border bg-card p-3" aria-labelledby="game-review">
      <h2 id="game-review" className="m-0 text-base">
        {tr.title}
      </h2>
      <div className="grid gap-1">
        <h3 className="m-0 text-sm font-medium text-muted-foreground">{tr.summary}</h3>
        <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-sm">
          {SUMMARY.filter((v) => counts[v]).map((v) => (
            <li key={v} className="flex items-center gap-1.5 tabular-nums">
              <span aria-hidden className={`size-2.5 rounded-full ${DOT[v]}`} />
              {t.verdict[v]}: {counts[v]}
            </li>
          ))}
        </ul>
      </div>
      <div className="grid gap-1">
        <h3 className="m-0 text-sm font-medium text-muted-foreground">{tr.errors}</h3>
        {errors.length ? (
          <>
            <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
              {errors.map((r) => (
                <li key={r.ply}>
                  <Button variant={focus === r.ply ? 'default' : 'outline'} size="sm" className="tabular-nums" onClick={() => onFocus(r.ply)}>
                    {moveLabel(r.ply)}
                    <span className={focus === r.ply ? undefined : TONE_TEXT[r.verdict]}>{ERROR_SYMBOL[r.verdict]}</span>
                  </Button>
                </li>
              ))}
            </ul>
            <Note className="m-0">{tr.legend}</Note>
          </>
        ) : (
          <Note className="m-0">{tr.noErrors}</Note>
        )}
      </div>
    </section>
  );
}
