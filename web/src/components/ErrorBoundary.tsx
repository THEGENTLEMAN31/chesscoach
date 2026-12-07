import { Component, type ErrorInfo, type ReactNode } from "react";

interface State {
  error: Error | null;
}

/** Filet de sécurité : une erreur de rendu affiche un message actionnable
 *  au lieu d'une page blanche. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Erreur de rendu non interceptée", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-dvh items-center justify-center px-4">
        <div className="w-full max-w-md rounded-xl border border-line bg-surface-1 p-6">
          <h1 className="text-lg font-semibold">Quelque chose a cassé</h1>
          <p className="mt-2 text-sm text-muted">
            L'interface a rencontré une erreur inattendue. Recharge la page pour
            reprendre ; tes parties et analyses sont en sécurité côté serveur.
          </p>
          <p className="mt-3 break-words rounded-lg bg-surface-3/60 px-3 py-2 text-xs text-muted">
            {this.state.error.message}
          </p>
          <button
            onClick={() => window.location.reload()}
            className="mt-4 rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink"
          >
            Recharger
          </button>
        </div>
      </div>
    );
  }
}
