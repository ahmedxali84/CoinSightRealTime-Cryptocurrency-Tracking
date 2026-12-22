"use client";

import { useEffect, useRef, useState } from "react";
import { GRACE_SECONDS, useAuth } from "@/lib/auth";

export default function AuthModal() {
  const { modal, closeAuth, setMode, login, signup } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const firstField = useRef<HTMLInputElement>(null);

  const mode = modal?.mode;
  const isSignup = mode === "signup";

  useEffect(() => {
    if (!modal) return;
    setError(null);
    firstField.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeAuth();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal, mode, closeAuth]);

  if (!modal) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (isSignup) await signup(name, email, password);
      else await login(email, password);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const trial = modal.reason === "trial";
  const title = trial ? "Your free preview has ended" : isSignup ? "Create your account" : "Welcome back";
  const subtitle = trial
    ? "Sign up free to keep using live prices, predictions, insights and the AI agent."
    : isSignup
      ? "Free forever. Takes 10 seconds."
      : "Log in to continue to CoinSight.";

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && closeAuth()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <button className="modal-close" onClick={closeAuth} aria-label="Close" title="Close">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6 L18 18 M18 6 L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>

        <h2 id="auth-title">{title}</h2>
        <p className="modal-sub">{subtitle}</p>

        <div className="segmented modal-tabs">
          <button type="button" className={isSignup ? "active" : ""} onClick={() => setMode("signup")}>
            Sign up
          </button>
          <button type="button" className={!isSignup ? "active" : ""} onClick={() => setMode("login")}>
            Log in
          </button>
        </div>

        <form className="auth-form" onSubmit={submit}>
          {isSignup && (
            <label>
              <span>Name</span>
              <input
                ref={firstField}
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                maxLength={60}
                required
              />
            </label>
          )}
          <label>
            <span>Email</span>
            <input
              ref={isSignup ? undefined : firstField}
              className="input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </label>
          <label>
            <span>Password</span>
            <input
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={isSignup ? "new-password" : "current-password"}
              minLength={isSignup ? 8 : undefined}
              required
            />
            {isSignup && <small className="muted">At least 8 characters</small>}
          </label>

          {error && <div className="callout callout-error">{error}</div>}

          <button className="btn btn-primary auth-submit" disabled={busy}>
            {busy ? "Please wait…" : isSignup ? "Create account" : "Log in"}
          </button>
        </form>

        {trial && (
          <button type="button" className="modal-later" onClick={closeAuth}>
            Not now - give me {GRACE_SECONDS} more seconds
          </button>
        )}
      </div>
    </div>
  );
}
