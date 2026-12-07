import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Button, Card } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { useToast } from "../lib/toast";

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const navigate = useNavigate();
  const { push } = useToast();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError("Les deux mots de passe ne correspondent pas.");
      return;
    }
    setBusy(true);
    try {
      await api.resetPassword(token, password);
      push("success", "Mot de passe modifié. Tu peux te connecter.");
      navigate("/login", { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Lien invalide ou expiré. Demande-en un nouveau.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <Card className="w-full max-w-sm">
        <div className="mb-6">
          <h1 className="text-xl font-semibold tracking-tight">Nouveau mot de passe</h1>
          <p className="mt-1 text-sm text-muted">
            Choisis un mot de passe d'au moins 8 caractères.
          </p>
        </div>
        {!token ? (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-red-500">
              Ce lien est incomplet : le jeton de réinitialisation est absent.
            </p>
            <Link to="/forgot-password" className="text-center text-sm text-accent hover:underline">
              Demander un nouveau lien
            </Link>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">Nouveau mot de passe</span>
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none transition-colors focus:border-accent"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">Confirme le mot de passe</span>
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none transition-colors focus:border-accent"
              />
            </label>
            {error ? <p className="text-sm text-red-500">{error}</p> : null}
            <Button type="submit" disabled={busy}>
              {busy ? "Enregistrement…" : "Enregistrer"}
            </Button>
            <Link to="/forgot-password" className="text-center text-sm text-muted hover:text-ink">
              Le lien ne marche pas ? En demander un autre
            </Link>
          </form>
        )}
      </Card>
    </div>
  );
}
