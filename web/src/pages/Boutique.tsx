import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Card, Spinner } from "../components/ui";
import { CheckIcon, StoreIcon } from "../components/icons";
import { api, ApiError } from "../lib/api";
import { formatPrice } from "../lib/cosmetics";
import { applyPersonalization } from "../lib/game/settings";
import { useShop } from "../lib/shop";
import { useToast } from "../lib/toast";
import type { ShopItem } from "../lib/types";

const KIND_TITLES: Record<string, { title: string; subtitle: string }> = {
  board: {
    title: "Thèmes d'échiquier",
    subtitle: "Change l'apparence des cases, sur le thème clair comme sur le sombre.",
  },
  accent: {
    title: "Couleurs d'accent",
    subtitle: "La teinte des liens, boutons et courbes principales.",
  },
  badge: {
    title: "Badges de profil",
    subtitle: "Un badge à afficher à côté de ton pseudo dans Cavalel.",
  },
};

function ItemPreview({ item }: { item: ShopItem }) {
  if (item.kind === "board") {
    const light = item.metadata.light ?? "#f0d9b5";
    const dark = item.metadata.dark ?? "#b58863";
    return (
      <span
        className="grid h-14 w-14 shrink-0 grid-cols-2 overflow-hidden rounded-lg border border-line"
        aria-hidden
      >
        <span style={{ background: light }} />
        <span style={{ background: dark }} />
        <span style={{ background: dark }} />
        <span style={{ background: light }} />
      </span>
    );
  }
  if (item.kind === "accent") {
    const dark = item.metadata.dark ?? "#6fa8dc";
    const light = item.metadata.light ?? "#2c6fa8";
    return (
      <span
        className="h-12 w-12 shrink-0 rounded-full border-4 border-surface-3"
        style={{ background: `linear-gradient(135deg, ${light}, ${dark})` }}
        aria-hidden
      />
    );
  }
  const color = item.metadata.color ?? "#e6b84a";
  const symbol = item.metadata.symbol ?? "♞";
  return (
    <span
      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border text-2xl"
      style={{
        color,
        borderColor: `${color}55`,
        background: `${color}18`,
      }}
      aria-hidden
    >
      {symbol}
    </span>
  );
}

function PriceButton({
  item,
  owned,
  busy,
  disabled,
  currency,
  onBuy,
}: {
  item: ShopItem;
  owned: boolean;
  busy: boolean;
  disabled: boolean;
  currency: string;
  onBuy: () => void;
}) {
  if (owned) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-400">
        <CheckIcon className="h-3.5 w-3.5" />
        Possédé
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onBuy}
      disabled={disabled || busy}
      className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#0070ba] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#005ea6] disabled:cursor-not-allowed disabled:opacity-50"
    >
      {busy ? <Spinner className="h-3.5 w-3.5" /> : null}
      Payer {formatPrice(item.price_cents, currency)} avec PayPal
    </button>
  );
}

export default function Boutique() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { push } = useToast();
  const catalog = useShop((s) => s.catalog);
  const bundle = useShop((s) => s.bundle);
  const owned = useShop((s) => s.owned);
  const bundleOwned = useShop((s) => s.bundleOwned);
  const currency = useShop((s) => s.currency);
  const paypalConfigured = useShop((s) => s.paypalConfigured);
  const paypalEnv = useShop((s) => s.paypalEnv);
  const loading = useShop((s) => s.loading);
  const error = useShop((s) => s.error);
  const fetchCatalog = useShop((s) => s.fetchCatalog);
  const applyEntitlements = useShop((s) => s.applyEntitlements);

  const [busySku, setBusySku] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);
  const handledReturn = useRef(false);
  const selectedSku = searchParams.get("sku");

  useEffect(() => {
    void fetchCatalog().then(() => applyPersonalization());
  }, [fetchCatalog]);

  useEffect(() => {
    if (handledReturn.current) return;
    const token = searchParams.get("token");
    const isReturn = searchParams.has("paypal_return");
    const isCancel = searchParams.has("paypal_cancel");
    if (!isReturn && !isCancel) return;
    handledReturn.current = true;

    const cleanQuery = () => {
      const next = new URLSearchParams(searchParams);
      next.delete("paypal_return");
      next.delete("paypal_cancel");
      next.delete("token");
      next.delete("PayerID");
      setSearchParams(next, { replace: true });
    };

    if (isCancel) {
      if (token) void api.shopCancelOrder(token).catch(() => undefined);
      cleanQuery();
      setNotice({
        type: "info",
        message: "Paiement annulé. Aucun montant n'a été débité.",
      });
      return;
    }

    if (!token) {
      cleanQuery();
      setNotice({
        type: "error",
        message: "Référence de paiement PayPal manquante.",
      });
      return;
    }

    void (async () => {
      try {
        const res = await api.shopCaptureOrder(token);
        applyEntitlements(res.owned, res.bundle_owned);
        applyPersonalization();
        setNotice({
          type: "success",
          message: "Paiement confirmé. Merci ! Ton cosmétique est débloqué.",
        });
        push("success", "Paiement confirmé.");
      } catch (err) {
        const message =
          err instanceof ApiError
            ? err.message
            : "La confirmation du paiement a échoué. Réessaie depuis la boutique.";
        setNotice({ type: "error", message });
        push("error", message);
      } finally {
        cleanQuery();
      }
    })();
  }, [applyEntitlements, push, searchParams, setSearchParams]);

  useEffect(() => {
    if (!selectedSku) return;
    const timer = window.setTimeout(() => {
      document
        .getElementById(`sku-${selectedSku}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [selectedSku, catalog.length]);

  const buy = async (sku: string) => {
    if (!paypalConfigured || busySku) return;
    setBusySku(sku);
    setNotice(null);
    try {
      const order = await api.shopCreateOrder(sku);
      window.location.assign(order.approve_url);
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : "Impossible de démarrer le paiement PayPal.";
      setNotice({ type: "error", message });
      push("error", message);
      setBusySku(null);
    }
  };

  const isOwned = (sku: string) => owned.includes(sku);

  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <StoreIcon className="h-5 w-5 text-accent" />
          Boutique
        </h1>
        <p className="mt-1 text-sm text-muted">
          Des cosmétiques pour personnaliser Cavalel. Paiement unique par PayPal,
          sans abonnement. Aucune donnée bancaire n'est saisie sur Cavalel : tu paies
          sur la page sécurisée de PayPal.
        </p>
      </div>

      {paypalConfigured && paypalEnv === "sandbox" ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-300">
          Mode sandbox PayPal : les paiements sont des tests, aucun argent réel n'est
          débité.
        </div>
      ) : null}

      {!paypalConfigured && !loading ? (
        <div className="rounded-xl border border-line bg-surface-2 px-4 py-2.5 text-xs text-muted">
          Le paiement PayPal n'est pas encore activé sur cette instance. Les articles
          restent visibles, mais l'achat est désactivé le temps de configurer les
          identifiants de l'application PayPal.
        </div>
      ) : null}

      {notice ? (
        <div
          role="status"
          className={`rounded-xl border px-4 py-2.5 text-sm ${
            notice.type === "success"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : notice.type === "error"
                ? "border-red-500/30 bg-red-500/10 text-red-300"
                : "border-line bg-surface-2 text-muted"
          }`}
        >
          {notice.message}
        </div>
      ) : null}

      {loading && catalog.length === 0 ? (
        <div className="flex justify-center py-16">
          <Spinner className="h-5 w-5 text-muted" />
        </div>
      ) : error && catalog.length === 0 ? (
        <Card className="text-sm text-red-400">
          Impossible de charger la boutique : {error}
        </Card>
      ) : (
        <>
          {bundle ? (
            <Card
              className={`border-accent/40 bg-gradient-to-br from-accent/10 to-surface-2 ${
                selectedSku === bundle.sku ? "ring-2 ring-accent" : ""
              }`}
            >
              <div id={`sku-${bundle.sku}`} className="flex flex-wrap items-center gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-2xl text-accent">
                  ♛
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold tracking-tight">
                      {bundle.name}
                    </h2>
                    <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent">
                      Meilleure offre
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted">{bundle.description}</p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  {!bundleOwned ? (
                    <span className="text-sm font-semibold">
                      {formatPrice(bundle.price_cents, currency)}
                    </span>
                  ) : null}
                  <PriceButton
                    item={bundle}
                    owned={bundleOwned}
                    busy={busySku === bundle.sku}
                    disabled={!paypalConfigured || !!busySku}
                    currency={currency}
                    onBuy={() => void buy(bundle.sku)}
                  />
                </div>
              </div>
            </Card>
          ) : null}

          {(["board", "accent", "badge"] as const).map((kind) => {
            const items = catalog.filter((i) => i.kind === kind);
            if (items.length === 0) return null;
            const heading = KIND_TITLES[kind];
            return (
              <section key={kind} className="flex flex-col gap-3">
                <div>
                  <h2 className="text-sm font-semibold tracking-tight">
                    {heading.title}
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">{heading.subtitle}</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {items.map((item) => {
                    const ownedItem = isOwned(item.sku);
                    const selected = selectedSku === item.sku;
                    return (
                      <Card
                        key={item.sku}
                        className={`flex items-start gap-3 ${
                          selected ? "ring-2 ring-accent" : ""
                        }`}
                      >
                        <div id={`sku-${item.sku}`}>
                          <ItemPreview item={item} />
                        </div>
                        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-sm font-medium">{item.name}</div>
                              <p className="mt-0.5 text-xs text-muted">
                                {item.description}
                              </p>
                            </div>
                            {!ownedItem ? (
                              <span className="shrink-0 text-xs font-semibold text-muted">
                                {formatPrice(item.price_cents, currency)}
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-1">
                            <PriceButton
                              item={item}
                              owned={ownedItem}
                              busy={busySku === item.sku}
                              disabled={!paypalConfigured || !!busySku}
                              currency={currency}
                              onBuy={() => void buy(item.sku)}
                            />
                          </div>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
