import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/admin/LoginForm";
import { authConfigProblem, isAdmin } from "@/lib/auth/dal";
import { ADMIN } from "@/lib/copy";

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
    </div>
  );
}
