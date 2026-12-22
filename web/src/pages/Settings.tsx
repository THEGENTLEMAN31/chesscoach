import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Card } from "../components/ui";
import { LockIcon, MoonIcon, StoreIcon, SunIcon } from "../components/icons";
import { api, ApiError } from "../lib/api";
import { useToast } from "../lib/toast";
import { currentTheme, setTheme } from "../lib/theme";
import type { Theme } from "../lib/theme";
import { useSession } from "../lib/session";
import { BADGES } from "../lib/cosmetics";
import { isSkuOwned, useShop } from "../lib/shop";
import {
  ACCENTS,
  BOARD_THEMES,
  accentSku,
  applyPersonalization,
  boardSku,
  isAccentUnlocked,
  isBoardUnlocked,
  loadSettings,
  saveSettings,
  type AccentId,
  type BoardThemeId,
  type EvalDisplay,
  type Settings as GameSettings,
} from "../lib/game/settings";

function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 text-left"
    >
      <span>
        <span className="block text-sm text-ink">{label}</span>
        {hint ? <span className="mt-0.5 block text-xs text-muted">{hint}</span> : null}
      </span>
      <span
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
          checked ? "bg-accent" : "bg-surface-3"
        }`}
        aria-hidden
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-ink/80 transition-transform ${
            checked ? "translate-x-5" : "translate-x-0.5"
          }`}
        />
      </span>
    </button>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mt-4 px-1 text-xs font-semibold uppercase tracking-wider text-muted first:mt-0">
      {children}
    </h2>
  );
}

export default function Settings() {
  const { user } = useSession();
  const navigate = useNavigate();
  const [theme, setThemeState] = useState<Theme>(currentTheme());
  const [game, setGame] = useState<GameSettings>(loadSettings);
  const { push } = useToast();
  const [exportBusy, setExportBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const fetchCatalog = useShop((s) => s.fetchCatalog);
  const ownedSkus = useShop((s) => s.owned);

  useEffect(() => {
    void fetchCatalog().then(() => {
      if (useShop.getState().loaded) {
        const current = loadSettings();
        let changed = false;
        if (!isBoardUnlocked(current.boardTheme)) {
          current.boardTheme = "auto";
          changed = true;
        }
        if (!isAccentUnlocked(current.accent)) {
          current.accent = "blue";
          changed = true;
        }
        if (current.equippedBadge && !isSkuOwned(current.equippedBadge)) {
          current.equippedBadge = null;
          changed = true;
        }
        if (changed) {
          saveSettings(current);
          setGame(current);
        }
      }
      applyPersonalization();
    });
  }, [fetchCatalog]);

  const exportData = async () => {
    setExportBusy(true);
    try {
      const blob = await api.exportData();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `cavalel-${user?.chesscom_username ?? "compte"}.json`;
      a.click();
      URL.revokeObjectURL(url);
      push("success", "Export téléchargé.");
    } catch (err) {
      push("error", err instanceof ApiError ? err.message : "Export impossible.");
    } finally {
      setExportBusy(false);
    }
  };

  const removeAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);
    setDeleteBusy(true);
    try {
      await api.deleteAccount(deletePassword, deleteConfirm);
      await useSession.getState().logout();
      push("success", "Compte supprimé.");
      navigate("/", { replace: true });
    } catch (err) {
      setDeleteError(
        err instanceof ApiError ? err.message : "Suppression impossible pour le moment.",
      );
    } finally {
      setDeleteBusy(false);
    }
  };

  const patchGame = (p: Partial<GameSettings>) => {
    const next = { ...game, ...p };
    setGame(next);
    saveSettings(next);
    applyPersonalization(next);
  };

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    setThemeState(next);
  };

  const logout = async () => {
    const { logout } = useSession.getState();
    await logout();
    navigate("/login", { replace: true });
  };

  const boardSettings: { key: keyof GameSettings; label: string; hint: string }[] = [
    {
      key: "clickToMove",
      label: "Clic pour jouer",
      hint: "Cliquer une pièce puis la case d'arrivée (sinon, glisser-déposer).",
    },
    {
      key: "showLegalMoves",
      label: "Montrer les coups légaux",
      hint: "Afficher les cases d'arrivée possibles sur l'échiquier.",
    },
    {
      key: "showPlayedArrow",
      label: "Flèche du coup joué",
      hint: "Sur l'échiquier, montrer la flèche du coup réellement joué.",
    },
    {
      key: "showBestArrow",
      label: "Flèche du meilleur coup",
      hint: "Montrer la flèche du meilleur coup calculé par le moteur.",
    },
  ];

  const exerciseSettings: { key: keyof GameSettings; label: string; hint: string }[] = [
    {
      key: "autoNextQuiz",
      label: "Enchaîner les exercices",
      hint: "Passer automatiquement au coup suivant après révélation.",
    },
  ];

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <h1 className="text-xl font-semibold tracking-tight">Réglages</h1>

      <SectionTitle>Compte</SectionTitle>
      <Card className="flex items-center justify-between">
        <div>
          <div className="text-sm font-medium">{user?.chesscom_username}</div>
          <div className="mt-0.5 text-xs text-muted">{user?.email}</div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void logout()}
          className="text-danger hover:bg-surface-3"
        >
          Se déconnecter
        </Button>
      </Card>

      <SectionTitle>Boutique</SectionTitle>
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium">
            <StoreIcon className="h-4 w-4 text-accent" />
            Boutique cosmétique
          </div>
          <p className="mt-0.5 text-xs text-muted">
            Thèmes d'échiquier, couleurs d'accent et badges à débloquer avec PayPal.
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => navigate("/boutique")}>
          Ouvrir la boutique
        </Button>
      </Card>

      <SectionTitle>Données & confidentialité</SectionTitle>
      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm text-ink">Exporter mes données</div>
            <p className="mt-0.5 text-xs text-muted">
              Toutes tes parties (PGN inclus), ton profil, tes objectifs et tes digests,
              dans un fichier JSON.
            </p>
          </div>
          <Button
            variant="ghost"
            onClick={() => void exportData()}
            disabled={exportBusy}
            className="text-xs"
          >
            {exportBusy ? "Préparation…" : "Télécharger"}
          </Button>
        </div>
        <div className="border-t border-line pt-3">
          <div className="text-sm text-danger">Supprimer mon compte</div>
          <p className="mt-0.5 text-xs text-muted">
            Définitif : compte, parties, analyses, exercices et objectifs sont effacés.
            Aucun retour possible.
          </p>
          {!deleteOpen ? (
            <Button
              variant="ghost"
              onClick={() => setDeleteOpen(true)}
              className="mt-2 text-xs text-danger"
            >
              Supprimer mon compte
            </Button>
          ) : (
            <form onSubmit={removeAccount} className="mt-3 flex flex-col gap-2">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-muted">Mot de passe</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-accent"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-muted">
                  Recopie ton pseudo chess.com : <b>{user?.chesscom_username}</b>
                </span>
                <input
                  type="text"
                  required
                  value={deleteConfirm}
                  onChange={(e) => setDeleteConfirm(e.target.value)}
                  className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-accent"
                />
              </label>
              {deleteError ? <p className="text-xs text-red-500">{deleteError}</p> : null}
              <div className="flex gap-2">
                <Button
                  type="submit"
                  disabled={deleteBusy}
                  className="bg-danger text-white hover:opacity-90"
                >
                  {deleteBusy ? "Suppression…" : "Confirmer la suppression"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setDeleteOpen(false);
                    setDeleteError(null);
                    setDeletePassword("");
                    setDeleteConfirm("");
                  }}
                >
                  Annuler
                </Button>
              </div>
            </form>
          )}
        </div>
      </Card>

      <SectionTitle>Affichage</SectionTitle>
      <Card className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {theme === "dark" ? (
              <MoonIcon className="h-4 w-4 text-muted" />
            ) : (
              <SunIcon className="h-4 w-4 text-muted" />
            )}
            <span className="text-sm">Thème clair</span>
          </div>
          <button
            role="switch"
            aria-checked={theme === "light"}
            onClick={toggleTheme}
            className={`relative h-6 w-11 rounded-full transition-colors ${
              theme === "light" ? "bg-accent" : "bg-surface-3"
            }`}
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-ink/80 transition-transform ${
                theme === "light" ? "translate-x-5" : "translate-x-0.5"
              }`}
            />
          </button>
        </div>
        <div className="border-t border-line pt-3">
          <span className="block text-sm text-ink">Affichage des pertes</span>
          <span className="mt-0.5 block text-xs text-muted">
            En pions (CPL) ou en points de probabilité de gain.
          </span>
          <div className="mt-3 flex items-center gap-1 rounded-lg border border-line bg-surface-3/50 p-1">
            {(["cp", "winprob"] as EvalDisplay[]).map((mode) => (
              <button
                key={mode}
                onClick={() => patchGame({ evalDisplay: mode })}
                className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  game.evalDisplay === mode
                    ? "bg-accent text-accent-ink"
                    : "text-muted hover:text-ink"
                }`}
              >
                {mode === "cp" ? "Pions" : "Probabilité"}
              </button>
            ))}
          </div>
        </div>
      </Card>

      <SectionTitle>Personnalisation</SectionTitle>
      <Card className="flex flex-col gap-4">
        <div>
          <span className="block text-sm text-ink">Thème de l'échiquier</span>
          <span className="mt-0.5 block text-xs text-muted">
            Choisis l'apparence des cases. « Auto » suit le thème clair/sombre. Les
            thèmes verrouillés se débloquent dans la boutique.
          </span>
          <div className="mt-2 flex flex-wrap gap-2">
            {(
              [
                "auto",
                ...(Object.keys(BOARD_THEMES) as Exclude<
                  BoardThemeId,
                  "auto" | "custom"
                >[]),
              ] as BoardThemeId[]
            ).map((id) => {
              const preset =
                id === "auto"
                  ? theme === "light"
                    ? BOARD_THEMES.walnut
                    : BOARD_THEMES.midnight
                  : BOARD_THEMES[id as Exclude<BoardThemeId, "auto" | "custom">];
              const label = id === "auto" ? "Auto" : preset.label;
              const sku = boardSku(id);
              const locked = sku !== null && !ownedSkus.includes(sku);
              const active = game.boardTheme === id && !locked;
              return (
                <button
                  key={id}
                  onClick={() =>
                    locked && sku
                      ? navigate(`/boutique?sku=${sku}`)
                      : patchGame({ boardTheme: id })
                  }
                  aria-pressed={active}
                  title={locked ? "Débloquer dans la boutique" : label}
                  className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "border-accent bg-accent/10 text-ink"
                      : locked
                        ? "border-line text-muted/70 hover:border-accent/40 hover:text-ink"
                        : "border-line text-muted hover:text-ink"
                  }`}
                >
                  <span
                    className="grid h-5 w-5 grid-cols-2 overflow-hidden rounded-[3px] border border-line"
                    aria-hidden
                  >
                    <span style={{ background: preset.light }} />
                    <span style={{ background: preset.dark }} />
                    <span style={{ background: preset.dark }} />
                    <span style={{ background: preset.light }} />
                  </span>
                  {label}
                  {locked ? <LockIcon className="h-3 w-3" /> : null}
                </button>
              );
            })}
          </div>
        </div>
        <div className="border-t border-line pt-3">
          <span className="block text-sm text-ink">Couleur d'accent</span>
          <span className="mt-0.5 block text-xs text-muted">
            La teinte des liens, boutons et courbes principales.
          </span>
          <div className="mt-2 flex flex-wrap gap-2">
            {(Object.keys(ACCENTS) as Exclude<AccentId, "custom">[]).map((id) => {
              const preset = ACCENTS[id];
              const sku = accentSku(id);
              const locked = sku !== null && !ownedSkus.includes(sku);
              const active = game.accent === id && !locked;
              return (
                <button
                  key={id}
                  onClick={() =>
                    locked && sku
                      ? navigate(`/boutique?sku=${sku}`)
                      : patchGame({ accent: id })
                  }
                  aria-pressed={active}
                  title={locked ? "Débloquer dans la boutique" : preset.label}
                  className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "border-accent bg-accent/10 text-ink"
                      : locked
                        ? "border-line text-muted/70 hover:border-accent/40 hover:text-ink"
                        : "border-line text-muted hover:text-ink"
                  }`}
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full"
                    style={{ background: preset.dark }}
                    aria-hidden
                  />
                  {preset.label}
                  {locked ? <LockIcon className="h-3 w-3" /> : null}
                </button>
              );
            })}
          </div>
        </div>
        <div className="border-t border-line pt-3">
          <span className="block text-sm text-ink">Badge de profil</span>
          <span className="mt-0.5 block text-xs text-muted">
            Affiche un badge à côté de ton pseudo. Les badges se débloquent dans la
            boutique.
          </span>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => patchGame({ equippedBadge: null })}
              aria-pressed={!game.equippedBadge}
              className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                !game.equippedBadge
                  ? "border-accent bg-accent/10 text-ink"
                  : "border-line text-muted hover:text-ink"
              }`}
            >
              Aucun
            </button>
            {BADGES.map((badge) => {
              const owned = ownedSkus.includes(badge.sku);
              const active = game.equippedBadge === badge.sku && owned;
              return (
                <button
                  key={badge.sku}
                  type="button"
                  onClick={() =>
                    owned
                      ? patchGame({ equippedBadge: badge.sku })
                      : navigate(`/boutique?sku=${badge.sku}`)
                  }
                  aria-pressed={active}
                  title={owned ? badge.label : "Débloquer dans la boutique"}
                  className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "border-accent bg-accent/10 text-ink"
                      : owned
                        ? "border-line text-muted hover:text-ink"
                        : "border-line text-muted/70 hover:border-accent/40 hover:text-ink"
                  }`}
                >
                  <span style={{ color: badge.color }} aria-hidden>
                    {badge.symbol}
                  </span>
                  {badge.label}
                  {!owned ? <LockIcon className="h-3 w-3" /> : null}
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      <SectionTitle>Échiquier</SectionTitle>
      <Card className="flex flex-col gap-4">
        {boardSettings.map((s) => (
          <Toggle
            key={s.key}
            checked={game[s.key] as boolean}
            onChange={(v) => patchGame({ [s.key]: v })}
            label={s.label}
            hint={s.hint}
          />
        ))}
      </Card>

      <SectionTitle>Exercices</SectionTitle>
      <Card className="flex flex-col gap-4">
        {exerciseSettings.map((s) => (
          <Toggle
            key={s.key}
            checked={game[s.key] as boolean}
            onChange={(v) => patchGame({ [s.key]: v })}
            label={s.label}
            hint={s.hint}
          />
        ))}
      </Card>
    </div>
  );
}
