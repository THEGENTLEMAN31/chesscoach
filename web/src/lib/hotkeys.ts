import { useEffect } from "react";

/**
 * Raccourcis clavier globaux, inspirés du filtrage de Lichess :
 * ignorés quand le focus est dans un champ de saisie, une zone éditable,
 * ou quand un dialogue modal est ouvert.
 */
function isTypingTarget(el: EventTarget | null): boolean {
  const node = el as HTMLElement | null;
  if (!node || !node.isConnected) return false;
  const tag = node.tagName;
  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return true;
  return node.isContentEditable === true;
}

function isModalOpen(): boolean {
  if (typeof document === "undefined") return false;
  if (document.querySelector("dialog[open]")) return true;
  return document.querySelector("[data-modal-open='true']") !== null;
}

/** Normalise une touche (ex. "→" vs "ArrowRight", "Espace" vs " "). */
export function normalizeKey(e: KeyboardEvent): string {
  if (e.key === " ") return "Espace";
  const map: Record<string, string> = {
    ArrowLeft: "←",
    ArrowRight: "→",
    ArrowUp: "↑",
    ArrowDown: "↓",
    Home: "Home",
    End: "End",
  };
  return map[e.key] ?? e.key;
}

/**
 * Enregistre des raccourcis clavier globaux.
 * map : { "→": handler, "F": handler, "?": handler, "Escape": handler }.
 * Les handlers sont ignorés dans les champs de saisie et les dialogues ouverts.
 * `deps` sert à re-enregistrer quand les closures changent (ex. index courant).
 */
export function useHotkeys(
  map: Record<string, (e: KeyboardEvent) => void>,
  deps: unknown[] = [],
) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (isModalOpen()) return;
      const key = normalizeKey(e);
      const handler = map[key];
      if (!handler) return;
      e.preventDefault();
      handler(e);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export interface Shortcut {
  keys: string[];
  label: string;
  /** Section dans la boîte d'aide. */
  section: string;
}

/** Registre central des raccourcis, pour l'aide « ? » et la cohérence. */
export const SHORTCUTS: Shortcut[] = [
  { keys: ["←", "→"], label: "Coup précédent / suivant", section: "Navigation" },
  { keys: ["↑", "↓"], label: "Début / fin de partie", section: "Navigation" },
  { keys: ["F"], label: "Retourner l'échiquier", section: "Plateau" },
  { keys: ["?"], label: "Aide clavier", section: "Général" },
  { keys: ["Espace"], label: "Indice (entraînement)", section: "Entraînement" },
  { keys: ["P"], label: "Passer (entraînement)", section: "Entraînement" },
  { keys: ["m"], label: "Saisir un coup au clavier", section: "Plateau" },
];
