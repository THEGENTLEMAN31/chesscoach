import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, Card, EmptyState, InlineError, Spinner } from "../components/ui";
import { api } from "../lib/api";
import { TIME_CLASS_LABEL } from "../lib/constants";
import type { GameOut } from "../lib/types";

const PAGE = 25;

function playerResult(g: GameOut): { label: string; cls: string } {
  if (g.result === "1/2-1/2")
    return { label: "Nulle", cls: "border-muted/50 text-muted" };
  const won =
    (g.player_color === "w" && g.result === "1-0") ||
    (g.player_color === "b" && g.result === "0-1");
  return won
    ? { label: "Victoire", cls: "border-accent/60 text-accent" }
    : { label: "Défaite", cls: "border-red-500/60 text-red-400" };
}

const ALL_STATUSES = [
  { value: "", label: "Tous" },
  { value: "analyzed", label: "Analysées" },
  { value: "pending", label: "En attente" },
];

const SCROLL_KEY = "games-scroll";

function opponentOf(g: GameOut): { name: string; elo: number | null; color: string } {
  if (g.player_color === "w") return { name: g.black, elo: g.black_elo, color: "Noirs" };
  return { name: g.white, elo: g.white_elo, color: "Blancs" };
}

function dayLabel(day: string): string {
  if (day === "Autres") return "Date inconnue";
  const d = new Date(day);
  const startOf = (x: Date) =>
    new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = (startOf(new Date()) - startOf(d)) / 86_400_000;
  if (diff === 0) return "Aujourd'hui";
  if (diff === 1) return "Hier";
  return d.toLocaleDateString("fr-FR", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export default function Games() {
  const navigate = useNavigate();
  const [timeClass, setTimeClass] = useState("");
  const [status, setStatus] = useState("analyzed");
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [games, setGames] = useState<GameOut[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pageRef = useRef(0);

  // debounce de la recherche
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const fetchPage = async (offset: number, append: boolean) => {
    const params: Record<string, string> = {
      limit: String(PAGE),
      offset: String(offset),
    };
    if (timeClass) params.time_class = timeClass;
    if (status) params.status = status;
    if (debouncedQ) params.q = debouncedQ;
    const res = await api.games(params);
    setGames((prev) => (append ? [...prev, ...res.items] : res.items));
    setTotal(res.total);
    setError(null);
    return res.items.length;
  };

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setGames([]);
    pageRef.current = 0;
    api
      .games({
        limit: String(PAGE),
        offset: "0",
        ...(timeClass ? { time_class: timeClass } : {}),
        ...(status ? { status } : {}),
        ...(debouncedQ ? { q: debouncedQ } : {}),
      })
      .then((res) => {
        if (!alive) return;
        setGames(res.items);
        setTotal(res.total);
        setLoading(false);
      })
      .catch((e) => {
        if (!alive) return;
        setError(String(e));
        setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeClass, status, debouncedQ]);

  const loadMore = async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const next = pageRef.current + 1;
      const items = await fetchPage(next * PAGE, true);
      if (items > 0) pageRef.current = next;
    } catch (e) {
      setError(String(e));
    } finally {
      setLoadingMore(false);
    }
  };

  // restauration du scroll au retour depuis une partie
  const restoredRef = useRef(false);
  useEffect(() => {
    if (loading || restoredRef.current) return;
    restoredRef.current = true;
    const saved = sessionStorage.getItem(SCROLL_KEY);
    if (saved) {
      sessionStorage.removeItem(SCROLL_KEY);
      requestAnimationFrame(() =>
        window.scrollTo(0, Math.min(Number(saved), document.body.scrollHeight)),
      );
    }
  }, [loading]);

  const groups = useMemo(() => {
    const byDay = new Map<string, GameOut[]>();
    for (const g of games) {
      const day = g.end_time ? new Date(g.end_time * 1000).toDateString() : "Autres";
      const arr = byDay.get(day) ?? [];
      arr.push(g);
      byDay.set(day, arr);
    }
    return [...byDay.entries()];
  }, [games]);

  const form = useMemo(() => {
    const first = games.slice(0, 10);
    if (first.length === 0) return null;
    let streak = 0;
    const counts = { w: 0, d: 0, l: 0 };
    for (const g of first) {
      const res = playerResult(g);
      const won = res.label === "Victoire";
      const lost = res.label === "Défaite";
      if (won) counts.w++;
      if (lost) counts.l++;
      if (res.label === "Nulle") counts.d++;
      if (streak === 0) streak = won ? 1 : lost ? -1 : 0;
      else if ((streak > 0 && won) || (streak < 0 && lost)) streak += streak > 0 ? 1 : -1;
      else if (res.label !== "Nulle") break;
    }
    return { ...counts, streak };
  }, [games]);

  const showForm = status !== "analyzed" || (debouncedQ === "" && !!form);
  const loaded = total ?? games.length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Parties</h1>
          <p className="mt-0.5 text-sm text-muted">
            {total !== null
              ? `${total} partie${total > 1 ? "s" : ""}${debouncedQ ? ` pour « ${debouncedQ} »` : ""}`
              : "Chargement…"}
          </p>
        </div>
        <Button onClick={() => navigate("/import")} size="sm">
          + Importer une partie
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2 sm:max-w-sm">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              className="h-4 w-4 shrink-0 text-muted"
              aria-hidden
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Adversaire, ouverture…"
              className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-muted"
              aria-label="Rechercher une partie"
            />
            {q ? (
              <button
                onClick={() => setQ("")}
                aria-label="Effacer la recherche"
                className="text-xs text-muted hover:text-ink"
              >
                ✕
              </button>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 rounded-lg border border-line bg-surface-2 p-1">
            {(["", "rapid", "blitz", "bullet"] as const).map((tc) => (
              <button
                key={tc}
                onClick={() => setTimeClass(tc)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  timeClass === tc ? "bg-surface-3 text-ink" : "text-muted hover:text-ink"
                }`}
              >
                {TIME_CLASS_LABEL[tc] ?? "Tous"}
              </button>
            ))}
          </div>
          <div className="flex gap-1 rounded-lg border border-line bg-surface-2 p-1">
            {ALL_STATUSES.map((s) => (
              <button
                key={s.value}
                onClick={() => setStatus(s.value)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  status === s.value
                    ? "bg-surface-3 text-ink"
                    : "text-muted hover:text-ink"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error ? (
        <InlineError
          message={`Impossible de charger les parties : ${error}`}
          onRetry={() => {
            setLoading(true);
            setGames([]);
            setDebouncedQ((d) => d);
          }}
        />
      ) : null}

      {loading ? (
        <div className="flex justify-center py-16">
          <Spinner className="h-5 w-5 text-muted" />
        </div>
      ) : games.length === 0 ? (
        total === 0 ? (
          <EmptyState
            title="Aucune partie analysée"
            text="Deux façons : synchroniser ton historique chess.com (rapid & blitz, le moteur du serveur analyse tout en arrière-plan) ou importer une partie précise en instantané sur ton appareil."
            action={
              <>
                <Button size="sm" onClick={() => navigate("/import")}>
                  + Importer une partie
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => navigate("/dashboard")}
                >
                  Synchroniser depuis le tableau de bord
                </Button>
              </>
            }
          />
        ) : (
          <p className="py-16 text-center text-sm text-muted">
            Aucune partie ne correspond à ces filtres.
          </p>
        )
      ) : (
        <div className="flex flex-col gap-4">
          {showForm ? (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs">
              <span className="text-muted">Forme (10 dernières) :</span>
              <span className="font-semibold text-eval-up tabular-nums">
                {form?.w ?? 0}V
              </span>
              <span className="font-medium text-muted tabular-nums">{form?.d ?? 0}N</span>
              <span className="font-semibold text-eval-down tabular-nums">
                {form?.l ?? 0}D
              </span>
              {form && form.streak !== 0 && (
                <span className={form.streak > 0 ? "text-eval-up" : "text-eval-down"}>
                  Série : {Math.abs(form.streak)}{" "}
                  {form.streak > 0 ? "victoire" : "défaite"}
                  {Math.abs(form.streak) > 1 ? "s" : ""} d'affilée
                </span>
              )}
            </div>
          ) : null}

          {groups.map(([day, dayGames]) => (
            <div key={day}>
              <div className="mb-1 flex items-baseline justify-between gap-2 px-0.5">
                <span className="text-xs font-semibold text-muted">{dayLabel(day)}</span>
                <span className="text-[11px] text-muted tabular-nums">
                  {dayGames.length} partie{dayGames.length > 1 ? "s" : ""}
                </span>
              </div>
              <Card className="overflow-hidden p-0">
                <ul className="flex flex-col">
                  {dayGames.map((g) => {
                    const res = playerResult(g);
                    const opp = opponentOf(g);
                    return (
                      <li key={g.id}>
                        <Link
                          to={`/games/${g.id}`}
                          onClick={() =>
                            sessionStorage.setItem(SCROLL_KEY, String(window.scrollY))
                          }
                          className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b border-line/60 px-3 py-2.5 transition-colors last:border-b-0 hover:bg-surface-3/50 md:grid-cols-[88px_minmax(0,1fr)_150px_72px_72px_70px]"
                        >
                          <span
                            className={`w-fit rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${res.cls}`}
                          >
                            {res.label}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm">
                              <b className="text-ink">{opp.name}</b>
                              {opp.elo ? (
                                <span className="text-xs text-muted"> ({opp.elo})</span>
                              ) : null}
                              <span className="ml-1.5 text-xs text-muted">
                                · {opp.color}
                              </span>
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-muted md:hidden">
                              {TIME_CLASS_LABEL[g.time_class] ?? g.time_class}
                              {g.opening_name ? ` · ${g.opening_name}` : ""}
                            </span>
                          </span>
                          <span className="hidden truncate text-xs text-muted md:block">
                            {g.opening_name ?? "—"}
                          </span>
                          <span className="hidden text-xs text-muted md:block">
                            {TIME_CLASS_LABEL[g.time_class] ?? g.time_class}
                          </span>
                          <span className="hidden text-xs text-muted md:block">
                            {g.time_control ?? ""}
                          </span>
                          <span className="flex flex-col items-end gap-0.5">
                            <span className="text-xs tabular-nums text-ink">
                              {g.accuracy !== null && g.accuracy !== undefined
                                ? `${g.accuracy}%`
                                : "—"}
                            </span>
                            <span className="text-[10px] text-muted md:hidden">
                              {g.end_time
                                ? new Date(g.end_time * 1000).toLocaleDateString(
                                    "fr-FR",
                                    {
                                      day: "2-digit",
                                      month: "short",
                                    },
                                  )
                                : ""}
                            </span>
                          </span>
                          <span className="hidden text-xs text-muted md:block">
                            {g.end_time
                              ? new Date(g.end_time * 1000).toLocaleDateString("fr-FR", {
                                  day: "2-digit",
                                  month: "short",
                                })
                              : "—"}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </div>
          ))}

          {loaded > games.length ? (
            <Button
              variant="secondary"
              onClick={() => void loadMore()}
              loading={loadingMore}
              className="mx-auto"
            >
              Charger les {Math.min(PAGE, loaded - games.length)} suivantes
              <span className="text-xs text-muted">
                ({games.length} sur {loaded})
              </span>
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
