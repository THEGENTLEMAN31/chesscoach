import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Board } from "../components/Board";
import EvalBar from "../components/EvalBar";
import MoveList from "../components/MoveList";
import { KeyboardHelp } from "../components/KeyboardHelp";
import { Card, IconButton } from "../components/ui";
import { CLASS_COLOR, CLASS_LABEL, TIME_CLASS_LABEL } from "../lib/constants";
import type { PlyOut } from "../lib/types";
import {
  ChevronRightIcon,
  FlipIcon,
  HelpIcon,
  SkipBackIcon,
  SkipForwardIcon,
} from "../components/icons";
import { useHotkeys } from "../lib/hotkeys";

interface DemoPly {
  ply: number;
  san: string;
  fen_before: string;
  fen_after: string;
  eval_before: { cp: number | null; mate: number | null };
  eval_after: { cp: number | null; mate: number | null };
  best_move: string | null;
  best_move_san: string | null;
  cp_loss: number | null;
  winprob_loss: number | null;
  classification: string | null;
  is_player: boolean;
  is_book: boolean;
  concept: string | null;
}

interface DemoGame {
  id: number;
  white: string;
  black: string;
  white_elo: number | null;
  black_elo: number | null;
  result: string;
  player_color: string;
  time_class: string;
  opening_name: string | null;
  accuracy: number | null;
  acpl: number | null;
  plies: DemoPly[];
}

function evalLabel(cp: number | null, mate: number | null): string {
  if (mate != null) return mate > 0 ? `M${mate}` : `-M${-mate}`;
  if (cp != null) return `${cp >= 0 ? "+" : ""}${(cp / 100).toFixed(1)}`;
  return "…";
}

export default function Demo() {
  const [game, setGame] = useState<DemoGame | null>(null);
  const [selected, setSelected] = useState(-1);
  const [flipped, setFlipped] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/demo/game.json")
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((g: DemoGame) => {
        setGame(g);
        // Position initiale = avant le premier coup.
        setSelected(g.plies.length > 0 ? g.plies[0].ply - 1 : -1);
      })
      .catch((e) => setError(String(e)));
  }, []);

  const ply = useMemo(() => {
    if (!game || selected < 0) return null;
    return game.plies.find((p) => p.ply === selected) ?? null;
  }, [game, selected]);

  const position = useMemo(() => {
    if (!game) return "";
    if (!ply) return game.plies[0]?.fen_before ?? "";
    return ply.fen_after ?? ply.fen_before;
  }, [game, ply]);

  const orientation = flipped
    ? game?.player_color === "b"
      ? "white"
      : "black"
    : game?.player_color === "b"
      ? "black"
      : "white";

  const moments = useMemo(() => {
    if (!game) return [];
    return game.plies
      .filter(
        (p) =>
          p.is_player &&
          p.classification &&
          ["blunder", "mistake"].includes(p.classification),
      )
      .sort((a, b) => (b.winprob_loss ?? 0) - (a.winprob_loss ?? 0))
      .slice(0, 3);
  }, [game]);

  const moveForward = () => {
    if (!game) return;
    const n = selected + 1;
    setSelected(n < game.plies.length ? n : game.plies.length - 1);
  };
  const moveBack = () => {
    setSelected(selected - 1 >= -1 ? selected - 1 : -1);
  };
  const moveToStart = () => setSelected(-1);
  const moveToEnd = () => {
    if (game) setSelected(game.plies.length - 1);
  };

  useHotkeys(
    {
      "←": moveBack,
      "→": moveForward,
      "↑": moveToStart,
      "↓": moveToEnd,
      Home: moveToStart,
      End: moveToEnd,
      F: () => setFlipped((f) => !f),
      "?": () => setHelpOpen((o) => !o),
    },
    [selected, game],
  );

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <Card>
          <p className="text-sm text-muted">
            Impossible de charger l'analyse d'exemple : {error}
          </p>
        </Card>
      </div>
    );
  }
  if (!game) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <Card>
          <p className="text-sm text-muted">Chargement…</p>
        </Card>
      </div>
    );
  }

  const cur = ply?.eval_after ?? game.plies[0]?.eval_before ?? { cp: null, mate: null };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-1 text-sm text-muted transition-colors hover:text-ink"
          >
            <ChevronRightIcon className="h-4 w-4 rotate-180" />
            Accueil
          </Link>
          <h1 className="mt-1 text-xl font-semibold tracking-tight">
            Analyse d'exemple, partie réelle
          </h1>
          <p className="mt-0.5 text-sm text-muted">
            Une vraie partie analysée par Stockfish. Navigue avec{" "}
            <b className="text-ink">← →</b>.
          </p>
        </div>
        <Link
          to="/register"
          className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition-opacity hover:opacity-90"
        >
          Analyser mes parties
          <ChevronRightIcon className="h-4 w-4" />
        </Link>
      </div>

      <Card className="py-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="font-medium text-ink">{game.white}</span>
          <span className="text-xs tabular-nums text-muted">{game.white_elo ?? "?"}</span>
          <span className="text-xs text-muted">vs</span>
          <span className="font-medium text-ink">{game.black}</span>
          <span className="text-xs tabular-nums text-muted">{game.black_elo ?? "?"}</span>
          <span className="rounded-md bg-surface-3 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-ink">
            {game.result}
          </span>
          <span className="text-[11px] text-muted">
            {TIME_CLASS_LABEL[game.time_class] ?? game.time_class}
            {game.opening_name ? ` · ${game.opening_name}` : ""}
          </span>
        </div>
        <p className="mt-0.5 text-[11px] text-muted">
          Précision : <b className="text-ink">{game.accuracy ?? "—"}%</b>
          {game.acpl !== null && game.acpl !== undefined ? (
            <>
              {" "}
              · ACPL : <b className="text-ink">{game.acpl}</b>
            </>
          ) : null}
        </p>
      </Card>

      <Card>
        <div className="mx-auto flex w-full max-w-[560px] items-stretch justify-center gap-3">
          <div className="min-w-0 flex-1">
            <Board fen={position} orientation={orientation} draggable={false} />
          </div>
          <div className="flex shrink-0 self-stretch">
            <EvalBar cp={cur.cp} label={evalLabel(cur.cp, cur.mate)} />
          </div>
        </div>
        <div className="mx-auto mt-3 flex w-full max-w-[560px] items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <IconButton label="Début" onClick={moveToStart} disabled={selected < 0}>
              <SkipBackIcon className="h-4 w-4" />
            </IconButton>
            <IconButton label="Coup précédent" onClick={moveBack} disabled={selected < 0}>
              <ChevronRightIcon className="h-4 w-4 rotate-180" />
            </IconButton>
            <IconButton
              label="Coup suivant"
              onClick={moveForward}
              disabled={selected >= game.plies.length - 1}
            >
              <ChevronRightIcon className="h-4 w-4" />
            </IconButton>
            <IconButton
              label="Fin"
              onClick={moveToEnd}
              disabled={selected >= game.plies.length - 1}
            >
              <SkipForwardIcon className="h-4 w-4" />
            </IconButton>
          </div>
          <span className="min-w-0 truncate text-sm text-muted">
            {ply ? (
              <>
                coup{" "}
                <b className="text-ink">
                  {Math.floor((ply.ply + 1) / 2)}… {ply.san}
                </b>{" "}
                {ply.classification &&
                ply.classification !== "book" &&
                ply.classification !== "best" &&
                ply.classification !== "good" ? (
                  <span style={{ color: CLASS_COLOR[ply.classification] }}>
                    {CLASS_LABEL[ply.classification]}
                  </span>
                ) : null}
              </>
            ) : (
              "position initiale"
            )}
          </span>
          <div className="flex items-center gap-1.5">
            <IconButton
              label="Retourner l'échiquier (F)"
              onClick={() => setFlipped((f) => !f)}
            >
              <FlipIcon className="h-4 w-4" />
            </IconButton>
            <IconButton label="Aide clavier (?)" onClick={() => setHelpOpen((o) => !o)}>
              <HelpIcon className="h-4 w-4" />
            </IconButton>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card>
          <h2 className="text-sm font-semibold tracking-tight">Coups</h2>
          <div className="mt-2 max-h-[46vh] overflow-y-auto pr-1">
            <MoveList
              plies={game.plies as unknown as PlyOut[]}
              selectedPly={selected}
              onSelect={setSelected}
            />
          </div>
        </Card>

        <div className="flex flex-col gap-4">
          <Card>
            <h2 className="text-sm font-semibold tracking-tight">
              Ce qui a coûté le plus
            </h2>
            {moments.length === 0 ? (
              <p className="mt-2 text-xs text-muted">Aucune erreur majeure.</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-2">
                {moments.map((p) => (
                  <li
                    key={p.ply}
                    className="flex items-center gap-2 rounded-lg border border-line/50 bg-surface-2/50 px-2.5 py-2"
                  >
                    <span
                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold"
                      style={{ backgroundColor: CLASS_COLOR[p.classification ?? ""] }}
                    >
                      {p.classification === "blunder" ? "‼" : "?"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-ink">
                        Coup {Math.floor((p.ply + 1) / 2)} · {p.san} (
                        {CLASS_LABEL[p.classification ?? ""]})
                      </p>
                      <p className="text-[10px] text-muted">
                        Perte : {p.winprob_loss ? `${p.winprob_loss} pts prob.` : "?"}
                        {p.concept ? ` · ${p.concept}` : ""}
                      </p>
                    </div>
                    <button
                      onClick={() => setSelected(p.ply)}
                      className="shrink-0 text-xs font-medium text-accent hover:underline"
                    >
                      Voir
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="border-accent/30">
            <p className="text-sm leading-relaxed text-muted">
              C'est exactement ça qu'on fait dans <b className="text-ink">Cavalel</b> :
              chaque erreur de <i>cette</i> partie devient un exercice que tu rejoues, et
              les erreurs qui se répètent remontent dans ton plan de progression.
            </p>
            <Link
              to="/register"
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline"
            >
              Voir mes propres erreurs
              <ChevronRightIcon className="h-4 w-4" />
            </Link>
          </Card>
        </div>
      </div>

      {helpOpen ? <KeyboardHelp onClose={() => setHelpOpen(false)} /> : null}
    </div>
  );
}
