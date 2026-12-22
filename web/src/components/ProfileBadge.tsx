import { BADGE_BY_SKU } from "../lib/cosmetics";
import { useShop } from "../lib/shop";

/** Badge de profil équipé (affiché seulement s'il est débloqué). */
export default function ProfileBadge({
  sku,
  compact = false,
  className = "",
}: {
  sku?: string | null;
  compact?: boolean;
  className?: string;
}) {
  const owned = useShop((s) => s.owned);
  if (!sku || !owned.includes(sku)) return null;
  const def = BADGE_BY_SKU[sku];
  if (!def) return null;
  return (
    <span
      title={`Badge ${def.label}`}
      aria-label={`Badge ${def.label}`}
      className={`inline-flex shrink-0 items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${className}`}
      style={{
        color: def.color,
        borderColor: `${def.color}55`,
        background: `${def.color}18`,
      }}
    >
      <span aria-hidden>{def.symbol}</span>
      {!compact ? <span>{def.label}</span> : null}
    </span>
  );
}
