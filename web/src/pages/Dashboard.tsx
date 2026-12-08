import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import {
  ChevronRightIcon,
  BoltIcon,
  RefreshIcon,
  ChartIcon,
  TargetIcon,
  ListIcon,
} from "../components/icons";
import { Button, Card, Spinner } from "../components/ui";
import EloChart from "../components/EloChart";
import { api } from "../lib/api";
import { CONCEPT_LABEL, formatDate, TIME_CLASS_LABEL } from "../lib/constants";
import { useSession } from "../lib/session";
import { useToast } from "../lib/toast";
import { buildEloPoints } from "../lib/game/elo-series";

export default function Dashboard() {
  const { user } = useSession();
  const { push } = useToast();
  const navigate = useNavigate();
  const statsQ = useQuery({ queryKey: ["stats"], queryFn: api.stats });
  const syncQ = useQuery({
    queryKey: ["sync"],
    queryFn: api.syncStatus,
    refetchInterval: 4000,
  });
  const recentQ = useQuery({
    queryKey: ["recent-games"],
    queryFn: () => api.games({ status: "analyzed", limit: "5" }),
  });
  const formQ = useQuery({
    queryKey: ["form-games"],
    queryFn: () => api.games({ status: "analyzed", limit: "20" }),
  });
  const nextExQ = useQuery({
    queryKey: ["next-exercise"],
    queryFn: () => api.exercices({ nombre: "1" }),
  });
  const nextExercise = nextExQ.data?.[0] ?? null;

  const objectivesQ = useQuery({
    queryKey: ["objectives"],
    queryFn: () => api.objectives(),
  });
  const rapidGamesQ = useQuery({
    queryKey: ["elo-rapid"],
    queryFn: () => api.games({ time_class: "rapid", limit: "120" }),
  });
  const blitzGamesQ = useQuery({
    queryKey: ["elo-blitz"],
    queryFn: () => api.games({ time_class: "blitz", limit: "120" }),
  });

  const digestQ = useQuery({ queryKey: ["digest"], queryFn: api.digestLatest });
  const [digestBusy, setDigestBusy] = useState(false);
  const digest = digestQ.data && digestQ.data.period ? digestQ.data : null;

  const generateDigest = async () => {
    setDigestBusy(true);
    try {
      await api.digestGenerate();
      await digestQ.refetch();
      push("success", "Digest de la semaine généré.");
    } catch {
      push("error", "Génération du digest impossible.");
    } finally {
      setDigestBusy(false);
    }
  };

  const running = syncQ.data?.running ?? false;
  const pending = syncQ.data?.pending_analysis ?? 0;
  const lastRun = syncQ.data?.last;

  const startSync = async () => {
    await api.sync(3);
    push("info", `${user?.chesscom_username ?? "Ton"} historique chess.com se charge…`);
    await syncQ.refetch();
  };

  const isEmpty =
    statsQ.data &&
    statsQ.data.by_time_class.length === 0 &&
    statsQ.data.move_classifications &&
    Object.keys(statsQ.data.move_classifications).length === 0;
  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (isEmpty && !running && !autoStartedRef.current) {
      autoStartedRef.current = true;
      void startSync();
    }
  }, [isEmpty, running]);

  const elo = useMemo(() => {
    const rapidPts = buildEloPoints(rapidGamesQ.data?.items ?? [], 60);
    const blitzPts = buildEloPoints(blitzGamesQ.data?.items ?? [], 60);
    const latestRapid = rapidPts.length ? rapidPts[rapidPts.length - 1].elo : null;
    const latestBlitz = blitzPts.length ? blitzPts[blitzPts.length - 1].elo : null;
    // Cadence mise en avant : Rapide (objectif principal), sinon Blitz.
    const primary = rapidPts.length
      ? { timeClass: "rapid" as const, points: rapidPts }
      : blitzPts.length
        ? { timeClass: "blitz" as const, points: blitzPts }
        : null;
    if (!primary) {
      return {
        series: [],
        target: null,
        current: null,
        first: null,
        delta: null,
        count: 0,
        timeClass: "",
        fromDate: null,
        toDate: null,
        latestRapid,
        latestBlitz,
      };
    }
    const target = objectivesQ.data?.targets?.[primary.timeClass] ?? null;
    const pts = primary.points.slice(-50);
    const first = pts.length ? pts[0].elo : null;
    const last = pts.length ? pts[pts.length - 1].elo : null;
    const fromDate = pts.length ? pts[0].date : null;
    const toDate = pts.length ? pts[pts.length - 1].date : null;
    const delta =
      first != null && last != null && pts.length > 1 ? Math.round(last - first) : null;
    const color = primary.timeClass === "rapid" ? "var(--chart-1)" : "var(--chart-2)";
    return {
      series: [
        {
          id: primary.timeClass,
          label: TIME_CLASS_LABEL[primary.timeClass] ?? primary.timeClass,
          color,
          points: pts,
        },
      ],
      target,
      current: last,
      first,
      delta,
      count: pts.length,
      timeClass: primary.timeClass,
      fromDate,
      toDate,
      latestRapid,
      latestBlitz,
    };
  }, [rapidGamesQ.data, blitzGamesQ.data, objectivesQ.data]);

  const form = useMemo(() => {
    const games = (formQ.data?.items ?? []).slice(0, 10);
    if (games.length === 0) return null;
    let wins = 0,
      draws = 0,
      losses = 0;
    let streak = 0;
    const accs: number[] = [];
    for (const g of games) {
      const won =
        (g.player_color === "w" && g.result === "1-0") ||
        (g.player_color === "b" && g.result === "0-1");
      const lost =
        (g.player_color === "w" && g.result === "0-1") ||
        (g.player_color === "b" && g.result === "1-0");
      if (won) wins++;
      else if (lost) losses++;
      else draws++;
      if (streak === 0) {
        if (won) streak = 1;
        else if (lost) streak = -1;
      } else if ((streak > 0 && won) || (streak < 0 && lost)) {
        streak += streak > 0 ? 1 : -1;
      } else if (!(g.result === "1/2-1/2")) {
        break;
      }
      if (g.accuracy != null) accs.push(g.accuracy);
    }
    const avgAcc = accs.length
      ? Math.round(accs.reduce((a, b) => a + b, 0) / accs.length)
      : null;
    // Précision récente = dernière partie analysée, tendance vs moyenne des 3 avant elle.
    const recentAcc = accs[0] ?? null;
    const older = accs.slice(1, 4);
    const olderAcc = older.length
      ? older.reduce((a, b) => a + b, 0) / older.length
      : null;
    const accDelta =
      recentAcc != null && olderAcc != null ? Math.round(recentAcc - olderAcc) : null;
    return {
      games: games.length,
      wins,
      draws,
      losses,
      streak,
      avgAcc,
      recentAcc,
      accDelta,
    };
  }, [formQ.data]);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">
          Bonjour, {user?.chesscom_username}
        </h1>
        <p className="mt-0.5 text-sm text-muted">Ton état de jeu, en un coup d'œil.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {isEmpty ? (
          <Card className="sm:col-span-4">
            <h2 className="text-base font-semibold tracking-tight">
              Bienvenue, {user?.chesscom_username}
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-muted">
              ChessCoach analyse tes parties et transforme tes vrais coups ratés en
              exercices personnels. Première étape : récupérer ton historique chess.com.
            </p>
            <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
              <div
                className={`h-full rounded-full bg-accent transition-all ${
                  running ? "animate-pulse" : ""
                }`}
                style={{ width: running ? "100%" : "0%" }}
              />
            </div>
            <p className="mt-2 text-sm text-muted">
              {running
                ? `Analyse en cours — ${pending} position${pending > 1 ? "s" : ""} en attente. Reviens dans quelques minutes : les cartes ci-dessous se rempliront toutes seules.`
                : "Prêt à lancer ta première synchronisation automatique."}
            </p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                {
                  icon: ChartIcon,
                  title: "Profil pédagogique",
                  text: "Forces, faiblesses et tendances calculées sur toutes tes parties analysées.",
                  to: "/progression",
                },
                {
                  icon: TargetIcon,
                  title: "Exercices sur mesure",
                  text: "Tes bévues rejouées en positions d'exercice, classées par concept à travailler.",
                  to: "/training",
                },
                {
                  icon: ListIcon,
                  title: "Révision coup par coup",
                  text: "Relis chaque partie avec l'évaluation moteur et le coup que tu aurais dû jouer.",
                  to: "/games",
                },
              ].map((s) => (
                <Link
                  key={s.title}
                  to={s.to}
                  className="group flex flex-col gap-2 rounded-xl border border-line bg-surface-2/60 p-3 transition-colors hover:border-accent/50"
                >
                  <s.icon className="h-4.5 w-4.5 text-accent" />
                  <span className="text-sm font-medium text-ink">{s.title}</span>
                  <span className="text-xs leading-relaxed text-muted">{s.text}</span>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-accent opacity-0 transition-opacity group-hover:opacity-100">
                    Découvrir
                    <ChevronRightIcon className="h-3.5 w-3.5" />
                  </span>
                </Link>
              ))}
            </div>
          </Card>
        ) : (
          <>
            {/* Action principale : le prochain exercice */}
            <Card
              className="sm:col-span-4"
              style={{ borderColor: "rgba(111,168,220,.28)" }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TargetIcon className="h-4 w-4 text-accent" />
                  <h2 className="text-sm font-medium text-muted">À travailler</h2>
                </div>
                {nextExercise?.concept ? (
                  <span className="rounded-md border border-accent/30 bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent">
                    {CONCEPT_LABEL[nextExercise.concept] ?? nextExercise.concept}
                  </span>
                ) : null}
              </div>
              {nextExQ.isLoading ? (
                <div className="flex h-14 items-center justify-center">
                  <Spinner className="h-5 w-5 text-muted" />
                </div>
              ) : nextExercise ? (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                  <p className="min-w-0 text-sm text-muted">
                    Trouve le coup du moteur — tu avais joué{" "}
                    <b className="text-ink">{nextExercise.san}</b>
                    {nextExercise.winprob_loss != null
                      ? ` (−${nextExercise.winprob_loss} pts de probabilité)`
                      : ""}
                    {nextExercise.phase ? ` · ${nextExercise.phase}` : ""}
                    {nextExercise.end_time
                      ? ` · du ${formatDate(nextExercise.end_time)}`
                      : ""}
                  </p>
                  <Button onClick={() => navigate("/training")} size="sm">
                    Commencer l'entraînement
                    <ChevronRightIcon className="ml-1 h-3.5 w-3.5" />
                  </Button>
                </div>
              ) : (
                <p className="mt-2 text-sm text-muted">
                  Analyse quelques parties pour voir apparaître tes exercices personnels.
                </p>
              )}
            </Card>

            {/* Stats compactes + courbe */}
            <Card className="sm:col-span-4">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <div className="text-xs text-muted">
                    {elo.timeClass ? (TIME_CLASS_LABEL[elo.timeClass] ?? "Elo") : "Elo"}
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-2xl font-semibold tracking-tight text-ink tabular-nums">
                      {elo.current ?? "—"}
                    </span>
                    {elo.delta != null ? (
                      <span
                        className={`text-xs ${elo.delta >= 0 ? "text-eval-up" : "text-eval-down"}`}
                      >
                        {elo.delta >= 0 ? "↗ +" : "↘ "}
                        {elo.delta}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    {elo.count > 0 ? `${elo.count} parties` : "aucune partie"}
                    {elo.target != null ? (
                      <>
                        {" "}
                        · objectif <b className="text-accent">{elo.target}</b>
                      </>
                    ) : null}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-muted">Forme (10 dernières)</div>
                  <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                    {form ? (
                      <span>
                        <span className="text-eval-up">{form.wins}V</span>{" "}
                        <span className="text-muted">{form.draws}N</span>{" "}
                        <span className="text-eval-down">{form.losses}D</span>
                      </span>
                    ) : (
                      "—"
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    {form?.streak ? (
                      <span
                        className={form.streak > 0 ? "text-eval-up" : "text-eval-down"}
                      >
                        {Math.abs(form.streak)} {form.streak > 0 ? "victoire" : "défaite"}
                        {Math.abs(form.streak) > 1 ? "s" : ""} d'affilée
                      </span>
                    ) : (
                      "aucune série"
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-muted">Précision récente</div>
                  <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                    {form?.recentAcc != null ? `${form.recentAcc}%` : "—"}
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    {form?.accDelta != null && form.accDelta !== 0 ? (
                      <span
                        className={form.accDelta > 0 ? "text-eval-up" : "text-eval-down"}
                      >
                        {form.accDelta > 0 ? "+" : ""}
                        {form.accDelta} pts vs moyenne
                      </span>
                    ) : (
                      "—"
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-muted">Cadences</div>
                  <div className="mt-1 text-lg font-semibold tracking-tight tabular-nums">
                    <span className="text-ink">{elo.latestRapid ?? "—"}</span>
                    <span className="text-xs text-muted"> rapide</span>
                    <span className="mx-1.5 text-muted">·</span>
                    <span className="text-ink">{elo.latestBlitz ?? "—"}</span>
                    <span className="text-xs text-muted"> blitz</span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    <Link to="/progression" className="text-accent hover:underline">
                      Voir ma progression
                    </Link>
                  </div>
                </div>
              </div>

              {elo.series.length > 0 &&
              elo.current != null &&
              elo.fromDate != null &&
              elo.toDate != null ? (
                <div className="mt-4">
                  <EloChart
                    series={elo.series}
                    variant="compact"
                    height={140}
                    smooth
                    smoothWindow={8}
                    target={elo.target}
                  />
                  <p className="mt-1 text-[11px] tabular-nums text-subtle">
                    {elo.first} → {elo.current} ·{" "}
                    {new Date(elo.fromDate).toLocaleDateString("fr-FR", {
                      day: "numeric",
                      month: "short",
                    })}{" "}
                    →{" "}
                    {new Date(elo.toDate).toLocaleDateString("fr-FR", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </p>
                </div>
              ) : null}
            </Card>

            {/* Parties récentes + synchronisation + digest */}
            <div className="grid grid-cols-1 gap-4 sm:col-span-4 lg:grid-cols-2">
              <Card>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-sm font-medium text-muted">Dernières parties</h2>
                  <Link
                    to="/games"
                    className="inline-flex items-center text-xs font-medium text-accent hover:underline"
                  >
                    Tout voir
                    <ChevronRightIcon className="ml-0.5 h-3 w-3" />
                  </Link>
                </div>
                {recentQ.isLoading ? (
                  <div className="flex justify-center py-6">
                    <Spinner className="h-5 w-5 text-muted" />
                  </div>
                ) : recentQ.data && recentQ.data.items.length > 0 ? (
                  <ul className="mt-2 flex flex-col">
                    {recentQ.data.items.map((g) => (
                      <li key={g.id}>
                        <Link
                          to={`/games/${g.id}`}
                          className="flex items-center justify-between gap-3 border-b border-line/40 py-2 text-sm transition-colors last:border-b-0 hover:text-ink"
                        >
                          <span className="min-w-0 truncate">
                            {g.white} <span className="text-muted">vs</span> {g.black}
                          </span>
                          <span className="flex shrink-0 items-center gap-2 text-xs text-muted tabular-nums">
                            <span>{TIME_CLASS_LABEL[g.time_class] ?? g.time_class}</span>
                            <span>{formatDate(g.end_time)}</span>
                            <span className="text-accent">
                              {g.accuracy !== null && g.accuracy !== undefined
                                ? `${g.accuracy}%`
                                : "—"}
                            </span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-muted">Aucune partie analysée.</p>
                )}
              </Card>

              <div className="flex flex-col gap-4">
                <Card>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <BoltIcon className="h-4 w-4 text-accent" />
                      <h2 className="text-sm font-medium text-muted">Synchronisation</h2>
                    </div>
                    <Button
                      onClick={() => void startSync()}
                      disabled={running}
                      variant="ghost"
                      size="sm"
                    >
                      <RefreshIcon
                        className={`h-3.5 w-3.5 ${running ? "animate-spin" : ""}`}
                      />
                      {running ? "En cours…" : "Synchroniser"}
                    </Button>
                  </div>
                  {running ? (
                    <p className="mt-1.5 text-xs text-muted">
                      Analyse en cours — {pending} position{pending > 1 ? "s" : ""} en
                      attente.
                    </p>
                  ) : lastRun ? (
                    <p className="mt-1.5 text-xs text-muted">
                      Dernière sync :{" "}
                      {lastRun.finished_at
                        ? formatDate(
                            Math.floor(new Date(lastRun.finished_at).getTime() / 1000),
                          )
                        : "en cours"}
                      {lastRun.games_analyzed
                        ? ` · ${lastRun.games_analyzed} parties analysées`
                        : ""}
                      {statsQ.data?.totals.avg_cp_loss != null ? (
                        <>
                          {" "}
                          · aCPL :{" "}
                          <b className="text-ink">{statsQ.data.totals.avg_cp_loss}</b>
                        </>
                      ) : null}
                    </p>
                  ) : (
                    <p className="mt-1.5 text-xs text-muted">
                      Aucune synchronisation passée.
                    </p>
                  )}
                </Card>

                <Card>
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-sm font-medium text-muted">
                      Digest{" "}
                      {digest?.period ? `· semaine du ${digest.period}` : "hebdomadaire"}
                    </h2>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void generateDigest()}
                      disabled={digestBusy}
                    >
                      {digestBusy ? "Génération…" : digest ? "Régénérer" : "Générer"}
                    </Button>
                  </div>
                  {digestQ.isLoading ? (
                    <div className="flex justify-center py-4">
                      <Spinner className="h-5 w-5 text-muted" />
                    </div>
                  ) : digest ? (
                    <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted line-clamp-4">
                      {digest.narrative}
                    </p>
                  ) : (
                    <p className="mt-2 text-sm text-muted">
                      Pas encore de digest. Génère le premier à partir de tes parties des
                      7 derniers jours.
                    </p>
                  )}
                </Card>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
