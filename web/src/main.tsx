import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "./App";
import ErrorBoundary from "./components/ErrorBoundary";
import { initTheme } from "./lib/theme";
import { registerSW } from "virtual:pwa-register";
import "./styles.css";

initTheme();
registerSW({ immediate: true });
try {
  // L'app a monté : autorise le filet anti-écran blanc lors d'un prochain déploiement.
  sessionStorage.removeItem("cavalel:boot-recovered");
} catch {
  /* stockage indisponible : on ignore */
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 30_000 },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);