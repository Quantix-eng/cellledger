import { FlaskConical } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/admin/LoginForm";
import { authConfigProblem, isAdmin } from "@/lib/auth/dal";
import { ADMIN, SANDBOX } from "@/lib/copy";

export const metadata: Metadata = { title: ADMIN.login.title, robots: { index: false } };

export default async function Login() {
  if (await isAdmin()) redirect("/admin");
  const problem = authConfigProblem();
  return (
    <div className="mx-auto max-w-sm px-5 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">{ADMIN.login.title}</h1>
      <p className="mt-2 text-sm text-ink-2">{ADMIN.login.intro}</p>
      <div className="card mt-6 p-5">
        {problem ? (
          <p role="alert" className="text-sm text-sev-critical">Admin disabled: {problem}</p>
        ) : (
          <LoginForm />
        )}
      </div>

      {/* The sandbox needs no password and works even when the admin is not configured. */}
      <div className="mt-6 flex items-center gap-3 text-xs text-muted" aria-hidden>
        <span className="h-px flex-1 bg-rule" />
        or
        <span className="h-px flex-1 bg-rule" />
      </div>
      <Link
        href="/admin/sandbox"
        className="sandbox-cta mt-6 flex items-center justify-center gap-2 rounded-[0.625rem] px-3.5 py-2.5 text-sm font-medium text-white"
      >
        <FlaskConical aria-hidden className="size-4" />
        {SANDBOX.enter}
      </Link>
      <p className="mt-2 text-center text-[13px] text-muted">{SANDBOX.enterHint}</p>
    </div>
  );
}
