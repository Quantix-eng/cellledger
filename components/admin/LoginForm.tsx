"use client";

import { LogIn } from "lucide-react";
import { useActionState } from "react";
import { login, type FormState } from "@/app/admin/actions";
import { ADMIN } from "@/lib/copy";

export function LoginForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(login, { error: null });
  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm text-ink-2">
        {ADMIN.login.username}
        <input
          name="username"
          type="text"
          required
          autoComplete="username"
          autoFocus
          className="rounded-lg border border-rule-strong bg-surface px-3 py-2 text-ink focus:border-brand/50 focus:outline-none"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm text-ink-2">
        {ADMIN.login.password}
        <input
          name="password"
          type="password"
          required
          autoComplete="current-password"
          className="rounded-lg border border-rule-strong bg-surface px-3 py-2 text-ink focus:border-brand/50 focus:outline-none"
        />
      </label>
      {state.error && <p role="alert" className="text-sm text-sev-critical">{state.error}</p>}
      <button type="submit" disabled={pending} className="btn justify-center disabled:opacity-60">
        <LogIn aria-hidden className="size-4" />
        {pending ? "…" : ADMIN.login.submit}
      </button>
    </form>
  );
}
