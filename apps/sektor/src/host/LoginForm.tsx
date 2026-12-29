/** The sign-in form on /admin/login: Sektor's own password login, plus the Google way in through /admin. */
import { TriangleAlert } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "../admin/ui/kit";

export default function LoginForm({ next }: { next: string }) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setReady(true), []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: String(form.get("email")).trim(), password: String(form.get("password")) }),
      });
      if (res.ok) return window.location.assign(next);
      const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      setError(res.status === 401 ? "That email and password don't match." : (body?.error?.message ?? "Sign-in failed. Try again."));
    } catch {
      setError("Could not reach the server. Try again.");
    }
    setBusy(false);
  };

  return (
    // method="post" keeps the password out of the address if the form is ever sent before the script runs.
    <form method="post" className="mt-8 grid gap-5" onSubmit={(event) => void submit(event)} data-testid="login-form">
      <div className="grid gap-1.5">
        <label className="label" htmlFor="login-email">Email</label>
        <input id="login-email" className="input" name="email" type="email" autoComplete="username" required maxLength={254} />
      </div>
      <div className="grid gap-1.5">
        <label className="label" htmlFor="login-password">Password</label>
        <input id="login-password" className="input" name="password" type="password" autoComplete="current-password" required maxLength={200} />
      </div>
      {error && (
        <p role="alert" className="flex items-start gap-2 text-[0.8125rem] text-warn">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />{error}
        </p>
      )}
      <Button type="submit" variant="primary" busy={busy} disabled={!ready} className="min-h-11 w-full text-sm!">Sign in</Button>
    </form>
  );
}
