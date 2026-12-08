import { Card, Kbd } from "./ui";
import { SHORTCUTS } from "../lib/hotkeys";

export function KeyboardHelp({
  onClose,
  title = "Raccourcis clavier",
}: {
  onClose: () => void;
  title?: string;
}) {
  const sections = [...new Set(SHORTCUTS.map((s) => s.section))];
  return (
    <Card className="border-accent/30">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
        <button
          onClick={onClose}
          className="text-xs font-medium text-muted hover:text-ink"
        >
          Fermer
        </button>
      </div>
      <div className="mt-3 flex flex-col gap-4">
        {sections.map((section) => (
          <div key={section}>
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
              {section}
            </h3>
            <ul className="mt-2 flex flex-col gap-2">
              {SHORTCUTS.filter((s) => s.section === section).map((s) => (
                <li
                  key={s.keys.join("+")}
                  className="flex items-center gap-2 text-sm text-muted"
                >
                  <span className="flex gap-1">
                    {s.keys.map((k) => (
                      <Kbd key={k}>{k}</Kbd>
                    ))}
                  </span>
                  {s.label}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Card>
  );
}
