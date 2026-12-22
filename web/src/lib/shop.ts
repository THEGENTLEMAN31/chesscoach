import { create } from "zustand";
import { persist } from "zustand/middleware";
import { api } from "./api";
import type { ShopItem } from "./types";

interface ShopState {
  catalog: ShopItem[];
  bundle: ShopItem | null;
  owned: string[];
  bundleOwned: boolean;
  currency: string;
  paypalConfigured: boolean;
  paypalEnv: string | null;
  loaded: boolean;
  loading: boolean;
  error: string | null;
  fetchCatalog: () => Promise<void>;
  applyEntitlements: (owned: string[], bundleOwned: boolean) => void;
  reset: () => void;
}

const INITIAL = {
  catalog: [] as ShopItem[],
  bundle: null as ShopItem | null,
  owned: [] as string[],
  bundleOwned: false,
  currency: "EUR",
  paypalConfigured: false,
  paypalEnv: null as string | null,
  loaded: false,
  loading: false,
  error: null as string | null,
};

/**
 * Boutique : catalogue + cosmétiques débloqués. Persisté pour que les thèmes
 * achetés restent appliqués hors-ligne (le serveur reste la source de vérité
 * au prochain chargement). `reset()` est appelé à la déconnexion.
 */
export const useShop = create<ShopState>()(
  persist(
    (set, get) => ({
      ...INITIAL,

      async fetchCatalog() {
        if (get().loading) return;
        set({ loading: true, error: null });
        try {
          const data = await api.shopCatalog();
          set({
            catalog: data.items,
            bundle: data.bundle,
            owned: data.owned,
            bundleOwned: data.bundle_owned,
            currency: data.currency,
            paypalConfigured: data.paypal_configured,
            paypalEnv: data.paypal_env,
            loaded: true,
            loading: false,
            error: null,
          });
        } catch (err) {
          set({
            loading: false,
            error: err instanceof Error ? err.message : "Boutique indisponible.",
          });
        }
      },

      applyEntitlements(owned, bundleOwned) {
        set({ owned, bundleOwned, loaded: true });
      },

      reset() {
        set({ ...INITIAL });
      },
    }),
    {
      name: "chesscoach:shop",
      partialize: (s) => ({
        catalog: s.catalog,
        bundle: s.bundle,
        owned: s.owned,
        bundleOwned: s.bundleOwned,
        currency: s.currency,
        paypalConfigured: s.paypalConfigured,
        paypalEnv: s.paypalEnv,
        loaded: s.loaded,
      }),
    },
  ),
);

/** Lecture synchrone (utilisable hors composant React). */
export function isSkuOwned(sku: string): boolean {
  return useShop.getState().owned.includes(sku);
}
