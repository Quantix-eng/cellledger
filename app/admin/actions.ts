"use server";

// Admin Server Actions. Each one checks the session itself (proxy.ts is only an early redirect).
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  authConfigProblem,
  clientIp,
  endSession,
  passwordMatches,
  requireAdmin,
  startSession,
} from "@/lib/auth/dal";
import {
  clearLoginFailures,
  getContact,
  loginBlocked,
  putContact,
  recordLoginFailure,
  removeContact,
  StoreUnavailable,
} from "@/lib/contacts/store";
import { ADMIN, DISMISS_REASONS } from "@/lib/copy";
import { findReport, loadReports } from "@/lib/reports";

export type FormState = { error: string | null };

// The throttle needs the contact store. If the store is down, login still works (the password is
// still checked) rather than locking the reviewer out; the store error is shown on the dashboard.
async function throttled<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof StoreUnavailable) return fallback;
    throw e;
  }
}

export async function login(_prev: FormState, form: FormData): Promise<FormState> {
  const problem = authConfigProblem();
  if (problem) return { error: problem };
  const ip = await clientIp();
  if (await throttled(() => loginBlocked(ip), false)) return { error: ADMIN.login.blocked };
  const username = String(form.get("username") ?? "");
  const password = String(form.get("password") ?? "");
  const expectedUser = process.env.ADMIN_USERNAME || "admin";
  const userOk = username.length > 0 && username === expectedUser;
  if (!password || !(passwordMatches(password) && userOk)) {
    await throttled(() => recordLoginFailure(ip), undefined);
    return { error: ADMIN.login.wrong };
  }
  await throttled(() => clearLoginFailures(ip), undefined);
  await startSession();
  redirect("/admin");
}

export async function logout() {
  await endSession();
  redirect("/admin/login");
}

export type ActionResult = { ok: true } | { ok: false; error: string };

function refresh() {
  revalidatePath("/admin");
  revalidatePath("/");
}

/** Mark a detected study as "not to contact" (e.g. a false positive found during review). */
export async function dismiss(id: string, reason: string): Promise<ActionResult> {
  await requireAdmin();
  const r = loadReports();
  if (r.state !== "ok" || !findReport(r.data, id)) return { ok: false, error: ADMIN.errors.unknownReport };
  if (!(reason in DISMISS_REASONS)) return { ok: false, error: ADMIN.errors.badReason };
  try {
    const existing = await getContact(id);
    if (existing?.status === "sent") return { ok: false, error: ADMIN.errors.alreadySent };
    await putContact({ id, status: "dismissed", reason, at: new Date().toISOString() });
  } catch (e) {
    return { ok: false, error: e instanceof StoreUnavailable ? e.message : ADMIN.errors.store };
  }
  refresh();
  return { ok: true };
}

/** Undo a dismissal (or clear a test send). A real send is never undone: it happened. */
export async function restore(id: string): Promise<ActionResult> {
  await requireAdmin();
  try {
    const existing = await getContact(id);
    if (existing?.status === "sent") return { ok: false, error: ADMIN.errors.alreadySent };
    await removeContact(id);
  } catch (e) {
    return { ok: false, error: e instanceof StoreUnavailable ? e.message : ADMIN.errors.store };
  }
  refresh();
  return { ok: true };
}
