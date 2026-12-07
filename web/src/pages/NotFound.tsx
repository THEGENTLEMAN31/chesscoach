import { Link } from "react-router-dom";
import { Card } from "../components/ui";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh items-center justify-center px-4">
      <Card className="w-full max-w-sm text-center">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">404</p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight">Page introuvable</h1>
        <p className="mt-2 text-sm text-muted">
          Ce lien ne correspond à aucune page de Cavalel.
        </p>
        <Link
          to="/"
          className="mt-4 inline-block rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink"
        >
          Retour à l'accueil
        </Link>
      </Card>
    </div>
  );
}
