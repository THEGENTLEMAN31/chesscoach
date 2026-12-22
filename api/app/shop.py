"""Boutique cosmétique Cavalel : catalogue serveur (source de vérité des prix)
et helpers de déblocage. Les cosmétiques sont purement visuels ; les
fonctionnalités d'analyse restent gratuites.

Chaque achat est un paiement unique PayPal. Le pack `cavalel_plus` débloque
tous les cosmétiques du catalogue (y compris ceux ajoutés plus tard).
"""
from __future__ import annotations

from decimal import Decimal, InvalidOperation
from typing import Any

import aiosqlite

CURRENCY = "EUR"
BUNDLE_SKU = "cavalel_plus"

# Catalogue : sku stable, type, nom, description, prix en centimes, métadonnées
# d'affichage (couleurs/symbole) reprises côté frontend.
CATALOG: list[dict[str, Any]] = [
    # --- thèmes d'échiquier premium (1,99 €)
    {
        "sku": "board_ruby",
        "kind": "board",
        "name": "Rubis",
        "description": "Cases claires rosées et cases sombres rouge profond.",
        "price_cents": 199,
        "metadata": {"light": "#f4dcd8", "dark": "#a44a4a"},
    },
    {
        "sku": "board_emerald",
        "kind": "board",
        "name": "Émeraude",
        "description": "Un vert profond et frais pour un échiquier élégant.",
        "price_cents": 199,
        "metadata": {"light": "#d8efe3", "dark": "#2f7d5b"},
    },
    {
        "sku": "board_amethyst",
        "kind": "board",
        "name": "Améthyste",
        "description": "Violet doux et prune pour un rendu nocturne.",
        "price_cents": 199,
        "metadata": {"light": "#e7def5", "dark": "#6b4fa0"},
    },
    {
        "sku": "board_copper",
        "kind": "board",
        "name": "Cuivre",
        "description": "Beige chaud et cuivre brossé, inspiré des échiquiers de club.",
        "price_cents": 199,
        "metadata": {"light": "#f3e2cf", "dark": "#a86b3c"},
    },
    {
        "sku": "board_ice",
        "kind": "board",
        "name": "Glace",
        "description": "Bleu glacier clair, très lisible en analyse longue.",
        "price_cents": 199,
        "metadata": {"light": "#e6f2f7", "dark": "#5c8fa8"},
    },
    {
        "sku": "board_onyx",
        "kind": "board",
        "name": "Onyx",
        "description": "Gris pierre et charbon, sobre et contrasté.",
        "price_cents": 199,
        "metadata": {"light": "#c9cdd2", "dark": "#4a4f57"},
    },
    # --- couleurs d'accent premium (1,49 €)
    {
        "sku": "accent_crimson",
        "kind": "accent",
        "name": "Carmin",
        "description": "Un rouge vif pour les liens, boutons et courbes.",
        "price_cents": 149,
        "metadata": {"dark": "#f87171", "light": "#b91c1c"},
    },
    {
        "sku": "accent_emerald",
        "kind": "accent",
        "name": "Émeraude",
        "description": "Un vert lumineux, calme et lisible.",
        "price_cents": 149,
        "metadata": {"dark": "#34d399", "light": "#047857"},
    },
    {
        "sku": "accent_sky",
        "kind": "accent",
        "name": "Ciel",
        "description": "Un bleu azur clair pour toute l'interface.",
        "price_cents": 149,
        "metadata": {"dark": "#38bdf8", "light": "#0369a1"},
    },
    {
        "sku": "accent_magenta",
        "kind": "accent",
        "name": "Magenta",
        "description": "Un fuchsia affirmé, parfait sur le thème sombre.",
        "price_cents": 149,
        "metadata": {"dark": "#e879f9", "light": "#a21caf"},
    },
    {
        "sku": "accent_indigo",
        "kind": "accent",
        "name": "Indigo",
        "description": "Un bleu-violet profond et élégant.",
        "price_cents": 149,
        "metadata": {"dark": "#818cf8", "light": "#4338ca"},
    },
    # --- badges de profil (1,49 €)
    {
        "sku": "badge_knight",
        "kind": "badge",
        "name": "Cavalier",
        "description": "Le badge du cavalier, à afficher à côté de ton pseudo.",
        "price_cents": 149,
        "metadata": {"symbol": "♞", "color": "#e6b84a"},
    },
    {
        "sku": "badge_bishop",
        "kind": "badge",
        "name": "Fou",
        "description": "Le badge du fou, précis et tranchant.",
        "price_cents": 149,
        "metadata": {"symbol": "♝", "color": "#7dd3fc"},
    },
    {
        "sku": "badge_rook",
        "kind": "badge",
        "name": "Tour",
        "description": "Le badge de la tour, solide et fiable.",
        "price_cents": 149,
        "metadata": {"symbol": "♜", "color": "#a3e635"},
    },
    {
        "sku": "badge_queen",
        "kind": "badge",
        "name": "Dame",
        "description": "Le badge de la dame, pour dominer l'échiquier.",
        "price_cents": 149,
        "metadata": {"symbol": "♛", "color": "#f472b6"},
    },
    {
        "sku": "badge_king",
        "kind": "badge",
        "name": "Roi",
        "description": "Le badge du roi, la pièce maîtresse.",
        "price_cents": 149,
        "metadata": {"symbol": "♚", "color": "#fb923c"},
    },
]

BUNDLE: dict[str, Any] = {
    "sku": BUNDLE_SKU,
    "kind": "bundle",
    "name": "Cavalel Plus",
    "description": (
        "Débloque tous les cosmétiques actuels et futurs : thèmes d'échiquier, "
        "couleurs d'accent et badges de profil. Paiement unique, sans abonnement."
    ),
    "price_cents": 999,
    "metadata": {},
}

ITEMS_BY_SKU: dict[str, dict[str, Any]] = {item["sku"]: item for item in CATALOG}
BUNDLE_BY_SKU: dict[str, dict[str, Any]] = {BUNDLE_SKU: BUNDLE}


def get_purchasable(sku: str) -> dict[str, Any] | None:
    """Retourne l'article (ou le pack) correspondant au sku, sinon None."""
    return ITEMS_BY_SKU.get(sku) or BUNDLE_BY_SKU.get(sku)


def amount_value(amount_cents: int) -> str:
    """Montant PayPal au format décimal à 2 chiffres (ex. 1.99)."""
    return f"{amount_cents / 100:.2f}"


def parse_amount(value: Any) -> Decimal | None:
    try:
        return Decimal(str(value)).quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError, TypeError):
        return None


async def owned_skus(db: aiosqlite.Connection, username: str) -> tuple[set[str], bool]:
    """Skus débloqués pour l'utilisateur + présence du pack complet.

    Si le pack est possédé, tous les articles du catalogue sont considérés
    comme débloqués (y compris ceux ajoutés après l'achat).
    """
    cur = await db.execute(
        "SELECT sku FROM cosmetic_purchases WHERE username=?", (username,)
    )
    purchased = {row["sku"] for row in await cur.fetchall()}
    bundle_owned = BUNDLE_SKU in purchased
    owned = set(purchased)
    if bundle_owned:
        owned.update(ITEMS_BY_SKU)
    return owned, bundle_owned


async def grant_entitlement(
    db: aiosqlite.Connection,
    *,
    username: str,
    sku: str,
    paypal_order_id: str | None,
    amount_cents: int | None,
    currency: str | None,
    source: str = "paypal",
) -> None:
    """Enregistre un déblocage (idempotent : UNIQUE(username, sku))."""
    await db.execute(
        "INSERT OR IGNORE INTO cosmetic_purchases "
        "(username, sku, paypal_order_id, amount_cents, currency, source) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (username, sku, paypal_order_id, amount_cents, currency, source),
    )


def validate_capture(order: dict[str, Any], captured: dict[str, Any]) -> tuple[bool, str]:
    """Vérifie que la capture PayPal correspond exactement à la commande attendue.

    Contrôle le statut, l'article, l'utilisateur, la devise et le montant pour
    empêcher toute validation d'un paiement partiel ou détourné.
    """
    if captured.get("status") != "COMPLETED":
        return False, "Le paiement n'est pas encore confirmé par PayPal."
    units = captured.get("purchase_units") or []
    if not isinstance(units, list) or not units:
        return False, "Réponse PayPal incomplète."
    unit = next(
        (u for u in units if isinstance(u, dict) and u.get("reference_id") == order["sku"]),
        None,
    )
    if unit is None:
        if len(units) == 1 and isinstance(units[0], dict):
            unit = units[0]
        else:
            return False, "Article PayPal introuvable dans la commande."
    custom_id = unit.get("custom_id")
    if custom_id is not None and custom_id != order["username"]:
        return False, "Cette commande appartient à un autre compte."
    ref_id = unit.get("reference_id")
    if ref_id is not None and ref_id != order["sku"]:
        return False, "Article de la commande inattendu."
    captures = (unit.get("payments") or {}).get("captures") or []
    capture = captures[0] if captures and isinstance(captures[0], dict) else None
    if not capture or capture.get("status") != "COMPLETED":
        return False, "La capture PayPal n'est pas finalisée."
    amount = capture.get("amount") or {}
    if amount.get("currency_code") != order["currency"]:
        return False, "Devise du paiement incorrecte."
    paid = parse_amount(amount.get("value"))
    expected = Decimal(order["amount_cents"]) / 100
    if paid is None or paid != expected:
        return False, "Montant du paiement incorrect."
    return True, ""
