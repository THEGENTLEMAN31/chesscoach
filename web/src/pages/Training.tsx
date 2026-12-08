import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Arrow } from "react-chessboard/dist/chessboard/types";
import { Chess, type Square } from "chess.js";
import { Board } from "../components/Board";
import { Button, Card, Kbd } from "../components/ui";
import { MoveInput } from "../components/MoveInput";
import { KeyboardHelp } from "../components/KeyboardHelp";
import { api } from "../lib/api";
import { CONCEPT_LABEL, CONCEPT_LIST, formatDate } from "../lib/constants";
import {
  legalMoveTargets,
  pieceAt,
  sideToMove,
  tryPlay,
  type Promo,
} from "../lib/game/board";
import type { Settings } from "../lib/game/settings";
import type { CustomSquareStyles } from "react-chessboard/dist/chessboard/types";
import { loadSettings } from "../lib/game/settings";
import type { PlayerProfile } from "../lib/profile-types";
import { useSession } from "../lib/session";
import type { EtudeStats, Exercise } from "../lib/types";
import { ChevronRightIcon, HelpIcon, LightbulbIcon } from "../components/icons";
import { useHotkeys } from "../lib/hotkeys";

type PendingPromo = { from: Square; to: Square } | null;

const SESSION_SIZE = 10;

export default function Training() {
  const { user } = useSession();
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [concept, setConcept] = useState<string>("");
  const [timeClass, setTimeClass] = useState("");
  const [gravity, setGravity] = useState("blunder");
  const [idx, setIdx] = useState(0);
  const [proposed, setProposed] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [hintShown, setHintShown] = useState(false);
  const [finished, setFinished] = useState(false);
  const [results, setResults] = useState<(boolean | null)[]>([]);
  const [etudes, setEtudes] = useState<EtudeStats | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [boardFen, setBoardFen] = useState<string | null>(null);
  const [selected, setSelected] = useState<Square | null>(null);
  const [pendingPromo, setPendingPromo] = useState<PendingPromo>(null);
  const [opponentReply, setOpponentReply] = useState<string | null>(null);
  const [settings] = useState<Settings>(loadSettings);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const moveInputRef = useRef<HTMLInputElement>(null);

  const resetRound = () => {
    setProposed(null);
    setRevealed(false);
    setHintShown(false);
    setBoardFen(null);
    setSelected(null);
    setPendingPromo(null);
    setOpponentReply(null);
  };

  const loadExercises = (c: string, tc?: string, grav?: string) => {
    const params: Record<string, string> = { nombre: String(SESSION_SIZE) };
    if (c) params.concept = c;
    if (tc) params.time_class = tc;
    if (grav && grav !== "all") params.classification = grav;
    api
      .exercices(params)
      .then((ex) => {
        setExercises(ex);
        setIdx(0);
        setResults(ex.map(() => null));
        setFinished(false);
        resetRound();
      })
      .catch((e) => setErr(String(e)));
  };

  useEffect(() => {
    api
      .profile("global")
      .then((p) => {
        // On charge la série recommandée du jour (diversifiée par concept) sans
        // verrouiller un seul thème ; l'utilisateur peut filtrer s'il le souhaite.
        setProfile(p as unknown as PlayerProfile);
      })
      .catch(() => {});
    api
      .etudeStats()
      .then((s) => setEtudes(s))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (concept === undefined) return;
    loadExercises(concept, timeClass, gravity);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [concept, timeClass, gravity]);

  const exercise = exercises[idx] ?? null;
  const answered = results.filter((r) => r !== null).length;
  const correct = results.filter((r) => r === true).length;
  const failed = results.filter((r) => r === false).length;

  const guessSan = useMemo(() => {
    if (!proposed || !exercise) return null;
    try {
      const b = new Chess(exercise.fen_before);
      const mv = b.move({
        from: proposed.slice(0, 2) as Square,
        to: proposed.slice(2, 4) as Square,
        promotion: proposed.length >= 5 ? (proposed[4] as Promo) : undefined,
      });
      return mv ? mv.san : null;
    } catch {
      return null;
    }
  }, [proposed, exercise]);

  const isCorrect = revealed && proposed === exercise?.best_move_uci;
  const bestMoveUci = exercise?.best_move_uci ?? null;

  const userMoveStyle = useMemo(() => {
    const style: CustomSquareStyles = {};
    if (revealed && proposed && exercise) {
      const from = proposed.slice(0, 2) as Square;
      const to = proposed.slice(2, 4) as Square;
      const color = isCorrect ? "rgba(63,181,98,0.2)" : "rgba(217,82,79,0.2)";
      style[from] = { background: color };
      style[to] = { background: color };
    }
    return style;
  }, [revealed, proposed, exercise, isCorrect]);

  const refMoveArrows = useMemo(() => {
    const arr: Arrow[] = [];
    if (exercise) {
      if (revealed) {
        const refMove = opponentReply ?? bestMoveUci;
        if (refMove) {
          const from = refMove.slice(0, 2) as Square;
          const to = refMove.slice(2, 4) as Square;
          const color = opponentReply ? "var(--color-accent)" : "var(--color-success)";
          arr.push([from as Arrow[0], to as Arrow[1], color]);
        }
      } else if (hintShown && bestMoveUci) {
        arr.push([
          bestMoveUci.slice(0, 2) as Arrow[0],
          bestMoveUci.slice(2, 4) as Arrow[1],
          "var(--color-accent)",
        ]);
      }
    }
    return arr;
  }, [revealed, hintShown, opponentReply, bestMoveUci]);

  if (err) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold tracking-tight">Entraînement</h1>
        <Card>
          <p className="text-sm text-muted">Erreur : {err}</p>
        </Card>
      </div>
    );
  }

  const recordAnswer = (ok: boolean, attempt: string | null) => {
    if (!exercise) return;
    api
      .recordEtude({
        username: user?.chesscom_username ?? "",
        time_class: "global",
        game_id: exercise.game_id,
        ply: exercise.ply,
        fen: exercise.fen_before,
        san: exercise.san,
        best_move_uci: exercise.best_move_uci,
        best_move_san: exercise.best_move_san,
        concept: exercise.concept ?? undefined,
        attempt: attempt ?? undefined,
        correct: ok,
      })
      .then(() =>
        api
          .etudeStats()
          .then((s) => setEtudes(s))
          .catch(() => {}),
      )
      .catch(() => {});
  };

  const reveal = (ok: boolean, attempt: string | null) => {
    setProposed(attempt);
    setRevealed(true);
    setHintShown(false);
    setResults((prev) => {
      const next = [...prev];
      next[idx] = ok;
      return next;
    });
    if (attempt) {
      const res = exercise
        ? tryPlay(
            exercise.fen_before,
            attempt.slice(0, 2) as Square,
            attempt.slice(2, 4) as Square,
            attempt.length >= 5 ? (attempt[4] as Promo) : undefined,
          )
        : null;
      if (res) setBoardFen(res.fen);
    }
    recordAnswer(ok, attempt);
    setSelected(null);
    setOpponentReply(null);
    if (attempt && exercise) {
      api
        .game(exercise.game_id)
        .then((g) => {
          const nextPly = g.plies.find((p) => p.ply === (exercise.ply as number) + 1);
          if (nextPly?.san) setOpponentReply(nextPly.san);
        })
        .catch(() => {});
    }
  };

  const playMove = (from: Square, to: Square, promo?: Promo) => {
    if (revealed || !exercise) return;
    const res = tryPlay(exercise.fen_before, from, to, promo);
    if (!res) return;
    const ok = res.uci === exercise.best_move_uci;
    reveal(ok, res.uci);
  };

  const passExercise = () => {
    if (revealed || !exercise) return;
    reveal(false, null);
  };

  const showSolution = () => {
    if (revealed || !exercise) return;
    reveal(false, null);
  };

  const hint = () => {
    if (revealed || !exercise) return;
    setHintShown(true);
  };

  const onSquareClick = (square: Square) => {
    if (revealed || !exercise || !settings.clickToMove || pendingPromo) return;
    const stm = sideToMove(exercise.fen_before);
    const piece = pieceAt(exercise.fen_before, square);
    if (!selected) {
      if (piece && piece.color === stm) setSelected(square);
      return;
    }
    if (square === selected) {
      setSelected(null);
      return;
    }
    if (piece && piece.color === stm) {
      setSelected(square);
      return;
    }
    const targets = legalMoveTargets(exercise.fen_before, selected);
    if (!targets.some((t) => t.to === square)) {
      setSelected(null);
      return;
    }
    setSelected(null);
    const isPawnPromo =
      pieceAt(exercise.fen_before, selected)?.type === "p" &&
      (square[1] === "1" || square[1] === "8");
    if (isPawnPromo) {
      setPendingPromo({ from: selected, to: square });
    } else {
      playMove(selected, square);
    }
  };

  const onDrop = (source: string, target: string, piece?: string) => {
    if (revealed || !exercise || pendingPromo) return false;
    const from = source as Square;
    const to = target as Square;
    const moving = pieceAt(exercise.fen_before, from);
    if (!moving) return false;
    let promotion: Promo | undefined;
    if (moving.type === "p" && (to[1] === "1" || to[1] === "8")) {
      promotion = ((piece?.[1] ?? "q").toLowerCase() as Promo) || "q";
    }
    const res = tryPlay(exercise.fen_before, from, to, promotion);
    if (!res) return false;
    playMove(from, to, promotion);
    return true;
  };

  const next = () => {
    if (idx + 1 >= exercises.length) {
      setFinished(true);
      return;
    }
    setIdx(idx + 1);
    resetRound();
  };

  const goTo = (i: number) => {
    if (i < 0 || i >= exercises.length) return;
    setIdx(i);
    const wasAnswered = results[i] !== null;
    if (wasAnswered) {
      setRevealed(true);
      setHintShown(false);
    } else {
      resetRound();
    }
  };

  const retryFailed = () => {
    const failedList = exercises.filter((_, i) => results[i] === false);
    if (failedList.length === 0) return;
    setExercises(failedList);
    setResults(failedList.map(() => null));
    setIdx(0);
    setFinished(false);
    resetRound();
  };

  const newSession = () => loadExercises(concept, timeClass, gravity);

  const conceptKeys = (profile?.concepts_missing || []).map((c) => c.key);
  const colorLabel = exercise?.color === "w" ? "les Blancs" : "les Noirs";

  const stmLabel = exercise
    ? sideToMove(exercise.fen_before) === "w"
      ? "Blancs"
      : "Noirs"
    : "";

  useHotkeys(
    {
      "?": () => setHelpOpen((o) => !o),
      Espace: () => {
        if (!revealed && exercise && !finished) hint();
      },
      P: () => {
        if (!revealed && exercise && !finished) passExercise();
      },
      m: () => {
        if (!revealed && exercise && !finished) moveInputRef.current?.focus();
      },
    },
    [revealed, exercise, finished, idx, exercises.length],
  );

  const activeFilterLabel = [
    concept ? (CONCEPT_LABEL[concept] ?? concept) : "",
    timeClass ? { rapid: "Rapide", blitz: "Blitz" }[timeClass as "rapid" | "blitz"] : "",
    gravity === "blunder"
      ? "Gaffes"
      : gravity === "blunder,mistake"
        ? "+ erreurs"
        : gravity === "blunder,mistake,inaccuracy"
          ? "+ imprécisions"
          : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Entraînement</h1>
          <p className="mt-0.5 max-w-xl text-sm text-muted">
            Tes pires bévues, rejouées en positions d'exercice. Trouve le coup du moteur
            {settings.clickToMove
              ? " : clique une pièce, puis sa case d'arrivée."
              : " : déplace une pièce sur l'échiquier."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {concept && exercises.length > 0 && (
            <button
              onClick={() => {
                setConcept("");
                setExercises([]);
              }}
              className="text-xs font-medium text-muted underline-offset-2 hover:text-ink hover:underline"
            >
              Changer de thème
            </button>
          )}
          <button
            onClick={() => setFiltersOpen((o) => !o)}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              filtersOpen || activeFilterLabel
                ? "border-accent/40 text-ink"
                : "border-line text-muted hover:border-surface-3 hover:text-ink"
            }`}
            aria-expanded={filtersOpen}
          >
            <span>Filtres</span>
            {activeFilterLabel && (
              <span className="max-w-48 truncate text-muted">· {activeFilterLabel}</span>
            )}
            <ChevronRightIcon
              className={`h-3.5 w-3.5 transition-transform ${filtersOpen ? "rotate-90" : ""}`}
            />
          </button>
        </div>
      </div>

      {filtersOpen && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => {
                setConcept("");
                loadExercises("", timeClass, gravity);
              }}
              className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                concept === ""
                  ? "border-accent bg-accent text-accent-ink"
                  : "border-line text-muted hover:border-surface-3 hover:text-ink"
              }`}
            >
              Tous
            </button>
            {CONCEPT_LIST.filter((k) => conceptKeys.includes(k)).map((k) => (
              <button
                key={k}
                onClick={() => {
                  setConcept(k);
                  loadExercises(k, timeClass, gravity);
                }}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                  concept === k
                    ? "border-accent bg-accent text-accent-ink"
                    : "border-line text-muted hover:border-surface-3 hover:text-ink"
                }`}
              >
                {CONCEPT_LABEL[k]}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1 rounded-lg border border-line bg-surface-2 p-1">
              {(
                [
                  { value: "", label: "Toutes cadences" },
                  { value: "rapid", label: "Rapide" },
                  { value: "blitz", label: "Blitz" },
                ] as const
              ).map((tc) => (
                <button
                  key={tc.value}
                  onClick={() => {
                    setTimeClass(tc.value);
                    loadExercises(concept, tc.value, gravity);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    timeClass === tc.value
                      ? "bg-surface-3 text-ink"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  {tc.label}
                </button>
              ))}
            </div>
            <div className="flex gap-1 rounded-lg border border-line bg-surface-2 p-1">
              {(
                [
                  { value: "blunder", label: "Gaffes" },
                  { value: "blunder,mistake", label: "+ erreurs" },
                  { value: "blunder,mistake,inaccuracy", label: "+ imprécisions" },
                ] as const
              ).map((g) => (
                <button
                  key={g.value}
                  onClick={() => {
                    setGravity(g.value);
                    loadExercises(concept, timeClass, g.value);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    gravity === g.value
                      ? "bg-surface-3 text-ink"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Bande de session */}
      {exercises.length > 0 && !finished ? (
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted tabular-nums">
            {correct}/{answered} {answered > 1 ? "trouvés" : "trouvé"}
          </span>
          <div className="flex flex-1 gap-1.5">
            {exercises.map((_, i) => {
              const r = results[i];
              const current = i === idx;
              return (
                <button
                  key={i}
                  onClick={() => goTo(i)}
                  aria-label={`Exercice ${i + 1}${r === true ? " réussi" : r === false ? " raté" : ""}`}
                  title={`Exercice ${i + 1}${r === true ? " · réussi" : r === false ? " · raté" : ""}`}
                  className={`h-1.5 flex-1 rounded-full transition-colors ${
                    current
                      ? "bg-accent"
                      : r === true
                        ? "bg-eval-up"
                        : r === false
                          ? "bg-eval-down"
                          : "bg-surface-3"
                  }`}
                />
              );
            })}
          </div>
          <button
            onClick={() => setHelpOpen((o) => !o)}
            aria-label="Aide clavier"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-3 hover:text-ink"
          >
            <HelpIcon className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {helpOpen ? <KeyboardHelp onClose={() => setHelpOpen(false)} /> : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* ---------------- zone de jeu ---------------- */}
        <div className="flex flex-col gap-3">
          {finished && exercises.length > 0 ? (
            <Card className="flex flex-col gap-4">
              <div>
                <h2 className="text-lg font-semibold tracking-tight">Session terminée</h2>
                <p className="mt-1 text-sm text-muted">
                  {correct} sur {answered} coups du moteur trouvés
                  {answered > 0 ? ` (${Math.round((correct / answered) * 100)}%)` : ""}.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {results.map((r, i) => (
                  <span
                    key={i}
                    className={`h-2.5 w-2.5 rounded-full ${
                      r === true
                        ? "bg-eval-up"
                        : r === false
                          ? "bg-eval-down"
                          : "bg-surface-3"
                    }`}
                    title={`Exercice ${i + 1}`}
                  />
                ))}
              </div>
              {failed > 0 ? (
                <p className="text-sm text-muted">
                  <b className="text-ink">{failed}</b> exercice{failed > 1 ? "s" : ""}{" "}
                  manqué
                  {failed > 1 ? "s" : ""} — rejoue-les pour les ancrer.
                </p>
              ) : (
                <p className="text-sm text-muted">Aucune erreur. Impeccable.</p>
              )}
              <div className="flex flex-wrap gap-2">
                {failed > 0 ? (
                  <Button onClick={retryFailed}>Refaire les {failed} ratés</Button>
                ) : null}
                <Button variant="secondary" onClick={newSession}>
                  Nouvelle série
                </Button>
                <Link
                  to="/progression"
                  className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline"
                >
                  Voir ma progression
                  <ChevronRightIcon className="h-4 w-4" />
                </Link>
              </div>
            </Card>
          ) : exercise ? (
            <>
              <Card style={{ borderColor: "rgba(111,168,220,.28)" }}>
                <div className="flex flex-wrap items-center gap-2">
                  {exercise.concept ? (
                    <span className="rounded-md border border-accent/30 bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent">
                      {CONCEPT_LABEL[exercise.concept] ?? exercise.concept}
                    </span>
                  ) : null}
                  {exercise.phase ? (
                    <span className="rounded-md border border-line bg-surface-3/60 px-2.5 py-1 text-xs text-muted">
                      {exercise.phase}
                    </span>
                  ) : null}
                  {hintShown && !revealed ? (
                    <span className="rounded-md border border-warning/40 bg-warning/10 px-2.5 py-1 text-xs font-medium text-warning">
                      Indice utilisé
                    </span>
                  ) : null}
                </div>
                {!revealed ? (
                  <p className="mt-2 text-sm text-muted">
                    Aux <b className="text-ink">{stmLabel}</b> de jouer. Trouve le
                    meilleur coup.
                  </p>
                ) : (
                  <p className="mt-2 text-sm text-muted">
                    Coup <b className="text-ink">{exercise.move_number}</b> ·{" "}
                    {exercise.white} vs {exercise.black} · {exercise.result}
                    {exercise.opening_name ? ` · ${exercise.opening_name}` : ""}
                    {exercise.end_time ? ` · ${formatDate(exercise.end_time)}` : ""}
                  </p>
                )}
              </Card>

              <div className="mx-auto w-full" style={{ width: "min(100%, 560px, 58vh)" }}>
                <Board
                  fen={boardFen ?? exercise.fen_before}
                  orientation={
                    (exercise.color ?? sideToMove(exercise.fen_before)) === "b"
                      ? "black"
                      : "white"
                  }
                  draggable={!revealed}
                  onPieceDrop={onDrop}
                  onSquareClick={onSquareClick}
                  arrows={refMoveArrows}
                  selected={selected}
                  pendingPromo={pendingPromo}
                  squareStyles={userMoveStyle}
                  onPromo={(p) => {
                    if (!pendingPromo) return;
                    const { from, to } = pendingPromo;
                    setPendingPromo(null);
                    playMove(from, to, p);
                  }}
                />
              </div>

              {/* Actions */}
              {!revealed ? (
                <div
                  className="flex flex-col gap-2"
                  style={{ width: "min(100%, 560px, 58vh)", margin: "0 auto" }}
                >
                  <div className="flex items-center gap-2">
                    <MoveInput
                      fen={exercise.fen_before}
                      onMove={(f, t, promo) => playMove(f, t, promo as Promo)}
                      inputRef={moveInputRef}
                      className="min-w-0 flex-1"
                      placeholder="Tape un coup : e2e4, Nc3, O-O…"
                    />
                    <span className="hidden shrink-0 items-center gap-1 text-[10px] text-muted sm:flex">
                      <Kbd>m</Kbd> focus
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <Button variant="secondary" size="sm" onClick={hint}>
                      <LightbulbIcon className="h-3.5 w-3.5" />
                      Indice
                    </Button>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={passExercise}
                        className="text-xs font-medium text-muted underline-offset-2 hover:text-ink hover:underline"
                      >
                        Passer
                      </button>
                      <button
                        onClick={showSolution}
                        className="text-xs font-medium text-muted underline-offset-2 hover:text-ink hover:underline"
                      >
                        Voir la solution
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  className="flex flex-wrap items-center justify-between gap-2"
                  style={{ width: "min(100%, 560px, 58vh)", margin: "0 auto" }}
                >
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => goTo(idx)}
                    disabled={!proposed}
                  >
                    Rejouer
                  </Button>
                  <Button size="sm" onClick={next}>
                    {idx + 1 >= exercises.length
                      ? "Terminer la session"
                      : "Exercice suivant"}
                    <ChevronRightIcon className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </>
          ) : (
            <Card>
              <div className="flex flex-col gap-2 py-6 text-center">
                <p className="text-sm text-muted">
                  Aucune bévue disponible pour ce concept.
                </p>
                <p className="mx-auto max-w-sm text-xs leading-relaxed text-muted/80">
                  Les exercices sont générés depuis{" "}
                  <b className="text-ink">tes parties analysées</b>. Analyse quelques
                  parties (synchronisation ou import) : elles apparaîtront ici
                  automatiquement, classées par concept.
                </p>
                <div className="flex justify-center gap-2">
                  <Link
                    to="/dashboard"
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    Synchroniser
                  </Link>
                  <span className="text-xs text-muted">·</span>
                  <Link
                    to="/import"
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    Importer une partie
                  </Link>
                </div>
              </div>
            </Card>
          )}

          {/* Feedback + suite (après la réponse) */}
          {exercise && revealed && !finished ? (
            <Card
              className={
                isCorrect
                  ? "border-eval-up/40 bg-eval-up/5"
                  : "border-eval-down/40 bg-eval-down/5"
              }
            >
              <div className="flex flex-col gap-1.5 text-sm">
                <p
                  className={
                    isCorrect ? "font-medium text-eval-up" : "font-medium text-eval-down"
                  }
                >
                  {isCorrect
                    ? "Exact ! C'était le coup du moteur."
                    : proposed
                      ? "Pas tout à fait…"
                      : "Solution révélée."}
                </p>
                {proposed ? (
                  <p>
                    Ton coup : <b className="text-ink">{guessSan ?? proposed}</b>
                  </p>
                ) : null}
                <p>
                  Solution : <b className="text-ink">{exercise.best_move_san}</b>
                </p>
                {opponentReply ? (
                  <p>
                    Réplique adverse (dans la partie) :{" "}
                    <b className="text-ink">{opponentReply}</b>
                  </p>
                ) : null}
                <p className="text-xs text-muted">
                  Dans ta partie, tu avais joué <b className="text-ink">{exercise.san}</b>{" "}
                  au coup {exercise.move_number}
                  {settings.evalDisplay === "cp" &&
                  exercise.cp_loss !== null &&
                  exercise.cp_loss !== undefined
                    ? ` — il perdait l'équivalent de ${(exercise.cp_loss / 100).toFixed(1)} pions`
                    : exercise.winprob_loss !== null &&
                        exercise.winprob_loss !== undefined
                      ? ` — il perdait ${exercise.winprob_loss} pts de probabilité`
                      : ""}
                  .
                </p>
                <Link
                  to={`/games/${exercise.game_id}?ply=${exercise.ply}`}
                  className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline"
                >
                  Voir dans la partie
                  <ChevronRightIcon className="h-4 w-4" />
                </Link>
                {exercise.line && exercise.line.length > 0 ? (
                  <div className="mt-2 border-t border-line pt-3">
                    <h3 className="text-sm font-semibold tracking-tight">
                      Suite de la partie
                    </h3>
                    <ul className="mt-1.5 flex flex-col gap-1">
                      {exercise.line.map((m, i) => (
                        <li
                          key={i}
                          className="flex items-center justify-between gap-2 text-sm"
                        >
                          <span>
                            <span className="text-muted">({i + 1})</span>{" "}
                            <b className="text-ink">{m.san}</b>
                          </span>
                          <span className="text-xs text-muted">
                            meilleur :{" "}
                            <b className="text-accent">{m.best_move_san ?? "—"}</b>
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1 text-xs text-muted">
                      Rejoue toute la séquence pour mieux la mémoriser.
                    </p>
                  </div>
                ) : null}
              </div>
            </Card>
          ) : null}
        </div>

        {/* ---------------- panneau latéral ---------------- */}
        <div className="flex flex-col gap-4">
          {exercise && !finished ? (
            <Card className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold tracking-tight">Session</h2>
                <span className="rounded-md border border-accent/30 bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent">
                  {answered}/{exercises.length}
                </span>
              </div>
              <div className="flex gap-4">
                <div>
                  <div className="text-xs text-muted">Trouvés</div>
                  <div className="mt-0.5 text-xl font-semibold tabular-nums text-eval-up">
                    {correct}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted">Manqués</div>
                  <div className="mt-0.5 text-xl font-semibold tabular-nums text-eval-down">
                    {failed}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted">Série</div>
                  <div className="mt-0.5 text-xl font-semibold tabular-nums">
                    {correct > 0
                      ? Math.round((correct / Math.max(1, answered)) * 100)
                      : 0}
                    %
                  </div>
                </div>
              </div>
              <div className="h-px bg-line" />
              <p className="text-xs text-muted">
                Tu jouais {colorLabel} · Exercice {idx + 1}/{exercises.length}
              </p>
            </Card>
          ) : null}

          {/* Suivi par concept */}
          <Card>
            <h2 className="text-sm font-semibold tracking-tight">Suivi par concept</h2>
            {etudes && etudes.by_concept.length > 0 ? (
              <ul className="mt-2 flex flex-col gap-2">
                {etudes.by_concept.map((c) => (
                  <li key={c.concept ?? "?"} className="flex flex-col gap-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-ink">
                        {c.concept ? (CONCEPT_LABEL[c.concept] ?? c.concept) : "Général"}
                      </span>
                      <span className="text-[11px] text-muted tabular-nums">
                        {c.correct}/{c.n} réussi{c.n > 1 ? "s" : ""} · {c.correct_rate}%
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, c.correct_rate)}%`,
                          backgroundColor:
                            c.correct_rate >= 80
                              ? "#3fb562"
                              : c.correct_rate >= 50
                                ? "#d9a441"
                                : "#d9534f",
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-muted">
                Réponds à quelques exercices pour voir ta maîtrise par concept. Un concept
                à ≥80% est considéré comme bien travaillé.
              </p>
            )}
            {etudes && etudes.n > 0 ? (
              <p className="mt-2 text-xs text-muted">
                Global : <b className="text-ink">{etudes.correct_rate}%</b> de réussite
                sur <b className="text-ink">{etudes.n}</b> tentative
                {etudes.n > 1 ? "s" : ""} ({etudes.last_7d} ces 7 derniers jours).
              </p>
            ) : null}
          </Card>
        </div>
      </div>
    </div>
  );
}
