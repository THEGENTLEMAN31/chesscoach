import { useState } from "react";
import type { Ref } from "react";
import { Chess, type Square } from "chess.js";

/**
 * Saisie d'un coup au clavier : SAN (`Nc3`, `O-O`, `c8=Q`) ou UCI (`e2e4`,
 * `e7e8q`). Valide contre la position fournie via chess.js.
 */
export function MoveInput({
  fen,
  onMove,
  disabled = false,
  inputRef,
  placeholder = "e2e4, Nc3, O-O…",
  className = "",
}: {
  fen: string;
  onMove: (from: Square, to: Square, promotion?: string) => void;
  disabled?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  placeholder?: string;
  className?: string;
}) {
  const [val, setVal] = useState("");
  const [err, setErr] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const input = val.trim();
    if (!input || disabled || !fen) return;
    try {
      const b = new Chess(fen);
      const mv = b.move(input);
      if (!mv) throw new Error("coup illégal");
      onMove(mv.from as Square, mv.to as Square, mv.promotion);
      setVal("");
      setErr(false);
    } catch {
      setErr(true);
    }
  };

  return (
    <form
      onSubmit={submit}
      className={`relative ${className}`}
      aria-label="Saisir un coup"
    >
      <input
        ref={inputRef}
        value={val}
        onChange={(e) => {
          setVal(e.target.value);
          setErr(false);
        }}
        onBlur={() => setErr(false)}
        placeholder={placeholder}
        disabled={disabled}
        aria-label="Saisir un coup au clavier (SAN ou UCI)"
        className={`h-8 w-full rounded-lg border bg-surface-2 px-2.5 text-xs text-ink outline-none transition-colors placeholder:text-muted disabled:opacity-40 ${
          err ? "border-danger/70 focus:border-danger" : "border-line focus:border-accent"
        }`}
      />
      {err ? (
        <span className="pointer-events-none absolute -top-3.5 right-0 rounded bg-surface-2 px-1 text-[10px] font-medium text-danger">
          Coup invalide
        </span>
      ) : null}
    </form>
  );
}
