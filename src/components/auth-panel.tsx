"use client";

import { useActionState, useState } from "react";
import { signInAction, signUpAction } from "@/app/actions";

export function AuthPanel({
  usernames,
  nextPath,
}: {
  usernames: string[];
  nextPath: string;
}) {
  const [mode, setMode] = useState<"signin" | "signup">(
    usernames.length ? "signin" : "signup",
  );
  const [signInState, signIn, signInPending] = useActionState(signInAction, {});
  const [signUpState, signUp, signUpPending] = useActionState(signUpAction, {});
  const state = mode === "signin" ? signInState : signUpState;
  const pending = mode === "signin" ? signInPending : signUpPending;

  return (
    <main className="setup-shell">
      <section className="auth-card">
        <p className="brand-name">RecipeRepo</p>
        <p className="eyebrow">YOUR RECIPE LIBRARY</p>
        <h1>{mode === "signin" ? "Welcome back." : "Join the kitchen."}</h1>
        <p className="muted">
          {mode === "signin"
            ? "Choose your name and enter your password or PIN."
            : "Create a username, add your email, and choose a password or PIN."}
        </p>
        <form className="auth-form" action={mode === "signin" ? signIn : signUp}>
          <input type="hidden" name="next" value={nextPath} />
          {mode === "signin" ? (
            <label>
              Your name
              <select name="username" required defaultValue={usernames[0] ?? ""}>
                {usernames.map((username) => (
                  <option key={username} value={username}>{username}</option>
                ))}
              </select>
            </label>
          ) : (
            <>
              <label>
                Username
                <input
                  name="username"
                  type="text"
                  autoComplete="username"
                  minLength={1}
                  maxLength={40}
                  required
                />
              </label>
              <label>
                Email
                <input name="email" type="email" autoComplete="email" required />
              </label>
            </>
          )}
          <label>
            Password or PIN
            <input
              name="password"
              type="password"
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              minLength={4}
              maxLength={128}
              required
            />
          </label>
          <button className="button" type="submit" disabled={pending}>
            {pending
              ? "One moment…"
              : mode === "signin"
                ? "Sign in"
                : "Create account"}
          </button>
        </form>
        {state.error && <p className="inline-error" role="alert">{state.error}</p>}
        {state.message && <p className="inline-success" role="status">{state.message}</p>}
        {(usernames.length > 0 || mode === "signin") && (
          <p className="auth-switch">
            {mode === "signin" ? "New to the recipe library? " : "Already registered? "}
            <button
              className="text-button"
              type="button"
              onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
            >
              {mode === "signin" ? "Create an account" : "Sign in"}
            </button>
          </p>
        )}
        <p className="field-note">Password resets are handled by the server administrator.</p>
      </section>
    </main>
  );
}
