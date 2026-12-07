import { useState } from "react";
import { Link } from "react-router-dom";
import { Button, Card } from "../components/ui";
import { api, ApiError } from "../lib/api";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.forgotPassword(email.trim());
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Demande impossible pour le moment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <Card className="w-full max-w-sm">
        <div className="mb-6">
          <h1 className="text-xl font-semibold tracking-tight">Mot de passe oublié</h1>
          <p className="mt-1 text-sm text-muted">
            Indique l'email de ton compte : tu recevras un lien pour choisir un
            nouveau mot de passe.
          </p>
        </div>
        {sent ? (
          <div className="flex flex-col gap-4">
            <p className="rounded-lg border border-line bg-surface-2/60 px-3 py-2 text-sm text-muted">
              Si un compte existe avec cet email, un lien vient de partir. Pense à
              regarder les spams. Le lien expire dans une heure.
            </p>
            <Link to="/login" className="text-center text-sm text-accent hover:underline">
              Retour à la connexion
            </Link>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">Email</span>
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none transition-colors focus:border-accent"
              />
            </label>
            {error ? <p className="text-sm text-red-500">{error}</p> : null}
            <Button type="submit" disabled={busy}>
              {busy ? "Envoi…" : "Recevoir le lien"}
            </Button>
            <Link to="/login" className="text-center text-sm text-muted hover:text-ink">
              Retour à la connexion
            </Link>
          </form>
        )}
      </Card>
    </div>
  );
}
