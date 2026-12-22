export interface BadgeDef {
  sku: string;
  label: string;
  symbol: string;
  color: string;
}

/** Badges de profil achetables (mêmes skus que le catalogue serveur). */
export const BADGES: BadgeDef[] = [
  { sku: "badge_knight", label: "Cavalier", symbol: "♞", color: "#e6b84a" },
  { sku: "badge_bishop", label: "Fou", symbol: "♝", color: "#7dd3fc" },
  { sku: "badge_rook", label: "Tour", symbol: "♜", color: "#a3e635" },
  { sku: "badge_queen", label: "Dame", symbol: "♛", color: "#f472b6" },
  { sku: "badge_king", label: "Roi", symbol: "♚", color: "#fb923c" },
];

export const BADGE_BY_SKU: Record<string, BadgeDef> = Object.fromEntries(
  BADGES.map((b) => [b.sku, b]),
);

export function formatPrice(cents: number, currency = "EUR"): string {
  try {
    return new Intl.NumberFormat("fr-FR", { style: "currency", currency }).format(
      cents / 100,
    );
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}
