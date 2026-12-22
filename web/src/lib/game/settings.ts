import { useEffect, useState } from "react";
import { isSkuOwned } from "../shop";

export type EvalDisplay = "cp" | "winprob";

export type BoardThemeId =
  | "auto"
  | "walnut"
  | "moss"
  | "ocean"
  | "sand"
  | "midnight"
  | "graphite"
  | "ruby"
  | "emerald"
  | "amethyst"
  | "copper"
  | "ice"
  | "onyx"
  | "custom";

export type AccentId =
  | "blue"
  | "teal"
  | "violet"
  | "amber"
  | "rose"
  | "crimson"
  | "emerald"
  | "sky"
  | "magenta"
  | "indigo"
  | "custom";

export interface Settings {
  clickToMove: boolean;
  showLegalMoves: boolean;
  evalDisplay: EvalDisplay;
  showPlayedArrow: boolean;
  showBestArrow: boolean;
  autoNextQuiz: boolean;
  boardTheme: BoardThemeId;
  boardLight: string;
  boardDark: string;
  accent: AccentId;
  accentCustom: string;
  equippedBadge: string | null;
}

export interface BoardPreset {
  label: string;
  light: string;
  dark: string;
  /** Cosmétique payant (sku serveur `board_<id>`). */
  premium?: boolean;
}

export interface AccentPreset {
  label: string;
  dark: string;
  light: string;
  /** Cosmétique payant (sku serveur `accent_<id>`). */
  premium?: boolean;
}

export const BOARD_THEMES: Record<
  Exclude<BoardThemeId, "auto" | "custom">,
  BoardPreset
> = {
  walnut: { label: "Noyer", light: "#f0d9b5", dark: "#b58863" },
  moss: { label: "Mousse", light: "#ebecd0", dark: "#739552" },
  ocean: { label: "Océan", light: "#dce8f2", dark: "#7fa3c0" },
  sand: { label: "Sable", light: "#f5e7c8", dark: "#c9a97a" },
  midnight: { label: "Minuit", light: "#9aa7b2", dark: "#5c6975" },
  graphite: { label: "Graphite", light: "#b9c2cb", dark: "#6b7784" },
  ruby: { label: "Rubis", light: "#f4dcd8", dark: "#a44a4a", premium: true },
  emerald: { label: "Émeraude", light: "#d8efe3", dark: "#2f7d5b", premium: true },
  amethyst: { label: "Améthyste", light: "#e7def5", dark: "#6b4fa0", premium: true },
  copper: { label: "Cuivre", light: "#f3e2cf", dark: "#a86b3c", premium: true },
  ice: { label: "Glace", light: "#e6f2f7", dark: "#5c8fa8", premium: true },
  onyx: { label: "Onyx", light: "#c9cdd2", dark: "#4a4f57", premium: true },
};

export const ACCENTS: Record<Exclude<AccentId, "custom">, AccentPreset> = {
  blue: { label: "Bleu", dark: "#6fa8dc", light: "#2c6fa8" },
  teal: { label: "Turquoise", dark: "#4fd1c5", light: "#0f766e" },
  violet: { label: "Violet", dark: "#b197fc", light: "#6d4ac4" },
  amber: { label: "Ambre", dark: "#e3b341", light: "#946200" },
  rose: { label: "Rose", dark: "#f78da7", light: "#b23a5b" },
  crimson: { label: "Carmin", dark: "#f87171", light: "#b91c1c", premium: true },
  emerald: { label: "Émeraude", dark: "#34d399", light: "#047857", premium: true },
  sky: { label: "Ciel", dark: "#38bdf8", light: "#0369a1", premium: true },
  magenta: { label: "Magenta", dark: "#e879f9", light: "#a21caf", premium: true },
  indigo: { label: "Indigo", dark: "#818cf8", light: "#4338ca", premium: true },
};

const KEY = "chesscoach:settings";
export const SETTINGS_EVENT = "chesscoach:settings";

const DEFAULTS: Settings = {
  clickToMove: true,
  showLegalMoves: true,
  evalDisplay: "cp",
  showPlayedArrow: true,
  showBestArrow: true,
  autoNextQuiz: false,
  boardTheme: "auto",
  boardLight: "#f0d9b5",
  boardDark: "#b58863",
  accent: "blue",
  accentCustom: "#6fa8dc",
  equippedBadge: null,
};

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(SETTINGS_EVENT));
    }
  } catch {
    /* stockage indisponible : on ignore */
  }
}

/** Skus cosmétiques associés à un thème / une couleur (null si gratuit). */
export function boardSku(id: BoardThemeId): string | null {
  if (id === "auto" || id === "custom") return null;
  return BOARD_THEMES[id]?.premium ? `board_${id}` : null;
}

export function accentSku(id: AccentId): string | null {
  if (id === "custom") return null;
  return ACCENTS[id]?.premium ? `accent_${id}` : null;
}

export function isBoardUnlocked(id: BoardThemeId): boolean {
  const sku = boardSku(id);
  return sku === null || isSkuOwned(sku);
}

export function isAccentUnlocked(id: AccentId): boolean {
  const sku = accentSku(id);
  return sku === null || isSkuOwned(sku);
}

/** Réagit aux changements de réglages (badge équipé, etc.). */
export function useGameSettingsState(): Settings {
  const [game, setGame] = useState<Settings>(loadSettings);
  useEffect(() => {
    const handler = () => setGame(loadSettings());
    window.addEventListener(SETTINGS_EVENT, handler);
    return () => window.removeEventListener(SETTINGS_EVENT, handler);
  }, []);
  return game;
}

function hexLuminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 0.5;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function currentTheme(): "dark" | "light" {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

/** Applique les préférences visuelles (échiquier + accent) sur :root. */
export function applyPersonalization(s: Settings = loadSettings()): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const theme = currentTheme();

  // Échiquier — un thème premium non débloqué retombe sur « Auto ».
  let light = s.boardLight;
  let dark = s.boardDark;
  if (s.boardTheme === "auto") {
    const preset = BOARD_THEMES[theme === "light" ? "walnut" : "midnight"];
    light = preset.light;
    dark = preset.dark;
  } else if (s.boardTheme === "custom") {
    /* couleurs personnalisées libres */
  } else if (isBoardUnlocked(s.boardTheme)) {
    const preset = BOARD_THEMES[s.boardTheme];
    if (preset) {
      light = preset.light;
      dark = preset.dark;
    }
  } else {
    const preset = BOARD_THEMES[theme === "light" ? "walnut" : "midnight"];
    light = preset.light;
    dark = preset.dark;
  }
  root.style.setProperty("--board-light", light);
  root.style.setProperty("--board-dark", dark);

  // Accent — une couleur premium non débloquée retombe sur « Bleu ».
  let accent = s.accentCustom;
  if (s.accent === "custom") {
    accent = s.accentCustom;
  } else if (isAccentUnlocked(s.accent)) {
    const preset = ACCENTS[s.accent];
    if (preset) accent = theme === "light" ? preset.light : preset.dark;
  } else {
    const preset = ACCENTS.blue;
    accent = theme === "light" ? preset.light : preset.dark;
  }
  const fg = hexLuminance(accent) > 0.55 ? "#0b0e11" : "#ffffff";
  root.style.setProperty("--color-accent", accent);
  root.style.setProperty("--color-accent-ink", fg);
  root.style.setProperty("--color-accent-soft", `color-mix(in srgb, ${accent} 15%, transparent)`);
  root.style.setProperty("--ring", accent);
  root.style.setProperty("--primary", accent);
  root.style.setProperty("--primary-foreground", fg);
  root.style.setProperty("--board-select-ring", accent);
}
