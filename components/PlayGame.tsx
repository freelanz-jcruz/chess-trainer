'use client';
import { ChartNoAxesColumn, Copy, Download, FileUp, Flag, Lightbulb, Play, RotateCcw, StepForward, Undo, Undo2, Upload, X } from 'lucide-react';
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
import { Switch } from '@/components/ui/switch';
import { useMoveEvaluator } from '@/lib/engine/use-engine';
import type { Assessment } from '@/lib/engine/evaluate';
import { confirmExplanation, explainMove, type Explanation } from '@/lib/engine/explain';
import { playUci, toUci, uciToSquares, type Color } from '@/lib/chess/game';
import { getEngine } from '@/lib/engine/browser';
import { useExplain, useSan, useT } from '@/lib/i18n/react';
import { continueFrom, fenAt, gameEnd, guessColor, parsePgn, replay, toPgn, type GameEnd, type SavedGame } from '@/lib/play/game';
import { getMessages, LOCALES } from '@/lib/i18n';
import { chooseMove, LEVEL_COUNT, levelElo } from '@/lib/play/levels';
import { countVerdicts, isError, reviewGame, type MoveReview } from '@/lib/play/review';
import type { Verdict } from '@/lib/engine/evaluate';
import { localDay } from '@/lib/progress/review';
import { PLAY_COLORS, useProgress, type PlayColor } from '@/lib/progress/store';
import { SITE_ORIGIN } from '@/lib/site';
import { cn } from '@/lib/utils';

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
  const { playColor, playLevel, playTraining, showCoordinates } = progress.settings;
  const setSetting = <K extends 'playColor' | 'playLevel' | 'playTraining'>(key: K, value: (typeof progress.settings)[K]) =>
    update((p) => ({ ...p, settings: { ...p.settings, [key]: value } }));

  const [importing, setImporting] = useState(false);
  const start = () => {
    const color: Color = playColor === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : playColor;
    update((p) => ({ ...p, game: { color, level: playLevel, moves: [], date: localDay(), ...(playTraining && { training: true }) } }));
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
          <div className="flex items-start gap-3">
            <Switch id="play-training" checked={playTraining} onCheckedChange={(v) => setSetting('playTraining', v)} className="mt-0.5" />
            <div className="grid gap-0.5">
              <Label htmlFor="play-training" className="font-medium">
                {tp.training.label}
              </Label>
              <Note className="m-0">{tp.training.help}</Note>
            </div>
          </div>
          <Controls>
            <Button onClick={start}>
              <Play /> {tp.start}
            </Button>
            {!importing && (
              <Button variant="outline" onClick={() => setImporting(true)}>
                <Upload /> {tp.import.open}
              </Button>
            )}
          </Controls>
          {importing && <PgnImport onCancel={() => setImporting(false)} />}
        </div>
      </Panel>
    </Trainer>
  );
}

/**
 * Jugada propia en espera en el modo entrenamiento. `best`: la que prefería Stockfish, que se enseña a petición
 * (`showBest`) sobre la posición de antes. `explanation`: por qué es un error, si se sabe.
 */
type Tentative = {
  uci: string;
  fenAfter: string;
  san: string;
  assessment?: Assessment;
  best?: string | null;
  explanation?: Explanation | null;
  showBest?: boolean;
};

/** Partida en curso o terminada. */
function GameView({ game }: { game: SavedGame }) {
  const { progress, update } = useProgress();
  const t = useT();
  const tp = t.play;
  const { san } = useSan();
  const explain = useExplain();
  const chess = useMemo(() => replay(game.moves), [game.moves]);
  // Memorizado: el efecto que hace jugar al rival depende de él y no debe repetirse en cada render.
  const end = useMemo(() => gameEnd(chess, { color: game.color, resigned: game.resigned, imported: game.imported }), [chess, game.color, game.resigned, game.imported]);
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

  // Evaluador del modo entrenamiento. Detener el motor siempre a través de él (`stopEngine`): si no, conservaría un
  // análisis cancelado que no termina nunca y la comprobación siguiente de esa posición se quedaría esperando.
  const { preAnalyze, evaluate, cancel: stopEngine } = useMoveEvaluator(progress.settings.engineTimeMs);

  // Revisión de la partida terminada (fase 8b): a petición, porque analiza todas las posiciones.
  const [reviewPct, setReviewPct] = useState<number | null>(null);
  const reviewCancelled = useRef(false);
  const stopReview = useCallback(() => {
    reviewCancelled.current = true;
    stopEngine();
    setReviewPct(null);
  }, [stopEngine]);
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
        { ...squares(game.moves[focused.ply]), brush: focused.verdict === 'correct' ? ('green' as const) : focused.verdict === 'good' ? ('blue' as const) : ('red' as const) },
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

  // Modo entrenamiento: la jugada propia se comprueba antes de guardarla; si es un error grave, queda en
  // espera (`tentative`) hasta que se repita o se juegue igualmente. La posición de antes se analiza mientras se piensa.
  const [tentative, setTentative] = useState<Tentative | null>(null);
  const checkingFor = useRef<number | null>(null);
  useEffect(() => {
    if (game.training && myTurn && !tentative) preAnalyze(chess.fen());
  }, [game.training, myTurn, tentative, chess, preAnalyze]);

  const append = useCallback(
    (uci: string, n: number) => update((p) => (p.game && p.game.moves.length === n ? { ...p, game: { ...p.game, moves: [...p.game.moves, uci] } } : p)),
    [update],
  );

  const onMove = useCallback(
    async (from: string, to: string, promotion?: string) => {
      if (!myTurn || view !== null || tentative) return;
      const uci = toUci(fen, from, to, promotion);
      const played = playUci(fen, uci);
      if (!played) return;
      const n = game.moves.length;
      if (!game.training || played.isCheckmate) return append(uci, n);
      setTentative({ uci, fenAfter: played.fenAfter, san: played.san });
      checkingFor.current = n;
      try {
        const assessment = await evaluate(fen, played.fenAfter);
        if (checkingFor.current !== n) return; // la partida cambió mientras se comprobaba
        if (assessment.verdict === 'blunder') {
          const explanation = explainMove(fen, uci, assessment.best, assessment.after);
          const warned: Tentative = { uci, fenAfter: played.fenAfter, san: played.san, assessment, best: assessment.best.bestMove };
          // El aviso sale enseguida; la explicación, cuando se confirma (solo si sigue siendo el mismo aviso).
          setTentative(warned);
          // Sin esperarla: si tarda o falla, no debe afectar a esta jugada ni a la siguiente.
          if (explanation) {
            confirmExplanation(getEngine(), fen, uci, explanation, { movetime: progress.settings.engineTimeMs })
              .then((ok) => ok && setTentative((t) => (t?.assessment === assessment ? { ...t, explanation } : t)))
              .catch(() => {});
          }
        } else {
          setTentative(null);
          append(uci, n);
        }
      } catch {
        if (checkingFor.current !== n) return;
        setTentative(null);
        append(uci, n); // sin motor no se puede comprobar: se juega
      } finally {
        if (checkingFor.current === n) checkingFor.current = null;
      }
    },
    [myTurn, view, tentative, fen, game.moves.length, game.training, append, evaluate, progress.settings.engineTimeMs],
  );
  const retry = () => {
    setTentative(null);
    preAnalyze(chess.fen());
  };
  const showBest = () => setTentative((t) => t && { ...t, showBest: true });
  const playAnyway = () => {
    if (!tentative) return;
    append(tentative.uci, game.moves.length);
    setTentative(null);
  };

  // Deshacer la última jugada propia (y la respuesta del rival, si ya la hizo).
  const myParity = game.color === 'white' ? 0 : 1;
  const lastMine = total - 1 - ((total - 1 - myParity + 2) % 2);
  const undo = () => {
    if (lastMine < 0) return;
    stopEngine();
    setTentative(null);
    update((p) => (p.game ? { ...p, game: continueFrom(p.game, lastMine) } : p));
    goTo(null);
  };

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

  // Seguir desde la posición que se está viendo: se borran las jugadas posteriores (también sirve para deshacer).
  // Si en esa posición le toca a Stockfish, el efecto de arriba lo hace jugar.
  const continueHere = (n: number) => {
    stopReview();
    setTentative(null);
    setDialog(false);
    update((p) => (p.game ? { ...p, game: continueFrom(p.game, n) } : p));
    goTo(null);
  };

  const resign = () => {
    stopEngine();
    setTentative(null);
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

  // Lista de jugadas: debajo del tablero en escritorio (así no alarga la columna derecha); en móvil, en una hoja
  // junto con los botones del PGN, que en escritorio van en la columna derecha.
  // Opciones al ver una posición anterior. En móvil se repiten en la hoja de jugadas, que tapa el panel.
  const viewControls = view !== null && (
    <div className="flex flex-wrap items-center gap-2">
      <Note className="m-0">{view === 0 ? tp.startPosition : tp.viewing(moveLabel(view - 1))}</Note>
      <Button variant="outline" size="sm" onClick={() => goTo(null)}>
        <Undo2 /> {tp.backToGame}
      </Button>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="outline" size="sm">
            <StepForward /> {tp.continueHere}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tp.continueTitle}</AlertDialogTitle>
            <AlertDialogDescription>{tp.continueText(Boolean(game.review), end !== null)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tp.continueCancel}</AlertDialogCancel>
            <AlertDialogAction onClick={() => continueHere(view)}>{tp.continueConfirm}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
  const movesList = (
    <div className="grid gap-1">
      <h2 className="m-0 text-base">{t.common.movesCount(Math.ceil(total / 2))}</h2>
      {total ? (
        <MoveList sans={sans} current={focused ? focused.ply : shown - 1} marks={marks} onSelect={(i) => goTo(i + 1 === total ? null : i + 1)} />
      ) : (
        <Note className="m-0">{tp.noMoves}</Note>
      )}
    </div>
  );
  const pgnButtons = (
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
  );
  const outcome = end && outcomeOf(end, game.color);
  const endText =
    end && (end.reason === 'checkmate' ? tp.end.checkmate(end.winner === game.color) : end.reason === 'declared' ? tp.end.declared(end.result) : tp.end[end.reason]);

  return (
    <Trainer className="trainer:grid-rows-[auto_1fr]">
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
        fen={tentative && !tentative.showBest ? tentative.fenAfter : fen}
        orientation={game.color}
        movable={myTurn && view === null && !tentative ? game.color : null}
        lastMove={tentative?.showBest ? null : tentative ? uciToSquares(tentative.uci) : focused ? null : lastMove}
        arrows={tentative ? tentativeArrows(tentative) : arrows}
        coordinates={progress.settings.showCoordinates}
        onMove={onMove}
      />
      <Panel className="trainer:row-span-2">
        <Statement className="grid gap-2">
          <Note className="m-0">
            {game.imported ? tp.importedInfo(game.color === 'white', end ? null : game.level) : tp.info(game.color === 'white', game.level, levelName)}
            {game.training && !end && ` · ${tp.training.on}`}
          </Note>
          {tentative?.assessment ? (
            <div className="grid gap-2">
              <Feedback
                state={{
                  kind: 'verdict',
                  verdict: 'blunder',
                  san: san(tentative.san),
                  loss: tentative.assessment.loss,
                  reason: tentative.assessment.reason,
                  explanation: tentative.explanation && explain(tentative.explanation, fen, tentative.uci),
                  text: tentative.showBest && tentative.best ? tp.training.bestWas(bestLabel(tentative.best, fen, san)) : tp.training.warning,
                }}
              />
              <Controls>
                <Button onClick={retry}>
                  <Undo /> {tp.training.retry}
                </Button>
                {tentative.best && !tentative.showBest && (
                  <Button variant="outline" onClick={showBest}>
                    <Lightbulb /> {tp.training.showBest}
                  </Button>
                )}
                <Button variant="outline" onClick={playAnyway}>
                  {tp.training.playAnyway}
                </Button>
              </Controls>
            </div>
          ) : end && outcome ? (
            <Callout ref={resultRef} tone={outcome === 'win' ? 'correct' : outcome === 'loss' ? 'mistake' : 'neutral'} role="status">
              <strong>{tp.resultTitle[outcome]}</strong> {endText}
            </Callout>
          ) : (
            <Callout role="status" className={myTurn && !tentative ? undefined : 'text-muted-foreground'}>
              {tentative ? tp.training.checking : myTurn ? (chess.inCheck() ? tp.yourTurnCheck : tp.yourTurn) : tp.thinking}
            </Callout>
          )}
        </Statement>
        {viewControls}
        <Controls>
          {end ? (
            <Button onClick={newGame}>
              <RotateCcw /> {tp.newGame}
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={undo} disabled={lastMine < 0 || view !== null || !!tentative} title={tp.undoTitle}>
                <Undo /> {tp.undo}
              </Button>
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
            </>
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
              explanation: focused.explanation && explain(focused.explanation, fen, game.moves[focused.ply]),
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
        {/* En móvil, tras un botón (hoja inferior); en escritorio, la lista va bajo el tablero (ver abajo) y el PGN aquí. */}
        <PanelExtras title={tp.movesTitle} label={tp.movesLabel} desktop={false}>
          {viewControls}
          {movesList}
          {pgnButtons}
        </PanelExtras>
        <div className="hidden trainer:grid">{pgnButtons}</div>
      </Panel>
      <div className="hidden content-start trainer:col-start-1 trainer:grid">{movesList}</div>
    </Trainer>
  );
}

const squares = (uci: string) => {
  const [from, to] = uciToSquares(uci);
  return { from, to };
};

/** Con la mejor jugada a la vista, esa y la hecha; si no, la respuesta del rival que castiga el error. */
function tentativeArrows({ uci, best, explanation, showBest }: Tentative): Arrow[] {
  if (showBest && best) return [{ ...squares(best), brush: 'green' }, { ...squares(uci), brush: 'red' }];
  const reply = explanation && 'line' in explanation ? explanation.line[0] : undefined;
  return reply ? [{ ...squares(reply), brush: 'red' }] : [];
}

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
  const [filter, setFilter] = useState<Verdict | null>(null);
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
  // Sin filtro se listan los errores; al tocar un total, solo las jugadas de esa valoración.
  const listed = reviews.filter((r) => (filter ? r.verdict === filter : isError(r.verdict)));
  return (
    <section className="grid gap-3 rounded-lg border border-border bg-card p-3" aria-labelledby="game-review">
      <h2 id="game-review" className="m-0 text-base">
        {tr.title}
      </h2>
      <div className="grid gap-1">
        <h3 className="m-0 text-sm font-medium text-muted-foreground">{tr.summary}</h3>
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0 text-sm">
          {SUMMARY.filter((v) => counts[v]).map((v) => (
            <li key={v}>
              <button
                type="button"
                aria-pressed={filter === v}
                title={filter === v ? tr.clearFilter : tr.filterBy(t.verdict[v])}
                onClick={() => setFilter(filter === v ? null : v)}
                className={cn(
                  'flex items-center gap-1.5 rounded-full border px-2.5 py-1 tabular-nums transition-colors',
                  filter === v ? 'border-primary bg-primary/15 text-foreground' : 'border-border hover:border-primary',
                )}
              >
                <span aria-hidden className={`size-2.5 rounded-full ${DOT[v]}`} />
                {t.verdict[v]}: {counts[v]}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="m-0 text-sm font-medium text-muted-foreground">{filter ? tr.filtered(t.verdict[filter]) : tr.errors}</h3>
          {filter && (
            <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => setFilter(null)}>
              <X /> {tr.clearFilter}
            </Button>
          )}
        </div>
        {listed.length ? (
          <>
            <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
              {listed.map((r) => (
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

/** Nombres con los que la app se pone a sí misma en sus PGN, en todos los idiomas («Tú», «You»). */
const YOU_NAMES = LOCALES.map((l) => getMessages(l).play.pgnNames.you);

/** Cargar una partida de un PGN pegado o de un fichero. Sustituye a la partida guardada (aquí no hay ninguna). */
function PgnImport({ onCancel }: { onCancel: () => void }) {
  const { update } = useProgress();
  const ti = useT().play.import;
  const tp = useT().play;
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<Color | null>(null);
  const parsed = useMemo(() => (text.trim() ? parsePgn(text) : null), [text]);
  const guessed = parsed?.ok ? guessColor(parsed.game, YOU_NAMES) : null;
  const color: Color = chosen ?? guessed ?? 'white';

  const onFile = async (file?: File) => {
    if (!file) return;
    setChosen(null);
    setText(await file.text());
  };
  const load = () => {
    if (!parsed?.ok) return;
    const { moves, white, black, result, date } = parsed.game;
    update((p) => ({
      ...p,
      game: {
        color,
        level: p.settings.playLevel,
        moves,
        date: date ?? localDay(),
        ...(p.settings.playTraining && { training: true }),
        imported: { white, black, ...(result && { result }) },
      },
    }));
  };

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-card p-3" aria-labelledby="pgn-import">
      <h2 id="pgn-import" className="m-0 text-base">
        {ti.open}
      </h2>
      <Note className="m-0">{ti.intro}</Note>
      <Label htmlFor="pgn-text" className="sr-only">
        {ti.label}
      </Label>
      <textarea
        id="pgn-text"
        value={text}
        onChange={(e) => {
          setChosen(null);
          setText(e.target.value);
        }}
        rows={5}
        spellCheck={false}
        placeholder={'[White "…"]\n\n1. e4 e5 2. Nf3 Nc6 …'}
        className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 font-mono text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
      <div>
        <Button variant="outline" size="sm" asChild>
          <label className="cursor-pointer">
            <FileUp /> {ti.file}
            <input type="file" accept=".pgn,text/plain,application/x-chess-pgn" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
        </Button>
      </div>
      {parsed && !parsed.ok && (
        <p role="alert" className="m-0 text-sm text-mistake">
          {ti.errors[parsed.error]}
        </p>
      )}
      {parsed?.ok && (
        <>
          <Note className="m-0">{ti.summary(parsed.game.white, parsed.game.black, Math.ceil(parsed.game.moves.length / 2), parsed.game.result)}</Note>
          <fieldset className="m-0 grid gap-2 border-0 p-0">
            <legend className="mb-2 p-0 text-sm font-medium">{ti.youPlayed}</legend>
            <RadioGroup aria-label={ti.youPlayed} className="flex flex-wrap gap-x-4 gap-y-2" value={color} onValueChange={(v) => setChosen(v as Color)}>
              {(['white', 'black'] as const).map((c) => (
                <Label key={c} className="cursor-pointer font-normal">
                  <RadioGroupItem value={c} />
                  {tp.colors[c]}
                </Label>
              ))}
            </RadioGroup>
          </fieldset>
        </>
      )}
      <Controls>
        <Button onClick={load} disabled={!parsed?.ok}>
          {ti.load}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {ti.cancel}
        </Button>
      </Controls>
    </section>
  );
}
