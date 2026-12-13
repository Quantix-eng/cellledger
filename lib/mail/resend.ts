// Sends one plain-text e-mail through the Resend REST API (no SDK). Server only.
// Test mode is the default: every message goes to Resend's test inbox (delivered@resend.dev) until
// MAIL_LIVE=1 is set on the server. Real sends need a domain verified in Resend (SPF/DKIM).
import "server-only";
import { SENDING_DISABLED, sendPolicy } from "./policy";

export const TEST_RECIPIENT = "delivered@resend.dev"; // default; override with MAIL_TEST_RECIPIENT

export type MailConfig = {
  enabled: boolean;
  ready: boolean;
  live: boolean;
  from: string | null;
  testRecipient: string;
  replyTo: string | null;
  signature: string;
};

export function mailConfig(): MailConfig {
  const p = sendPolicy(process.env);
  // Sending is retired (see SENDING_DISABLED): whatever the environment says, nothing is sent.
  return SENDING_DISABLED ? { ...p, enabled: false, ready: false, live: false } : p;
}

// Local end-to-end tests point this at a mock server. Ignored on Vercel, so production always
// talks to Resend itself.
const resendBase = () => (!process.env.VERCEL && process.env.CELLLEDGER_RESEND_URL) || "https://api.resend.com";

export type SendResult = { ok: true; id: string } | { ok: false; status: number; error: string };

export async function sendMail(msg: { to: string; subject: string; text: string; idempotencyKey: string; reportId: string }): Promise<SendResult> {
  const cfg = mailConfig();
  if (!cfg.ready) {
    return { ok: false, status: 503, error: cfg.enabled ? "Resend is not configured." : "E-mail sending is switched off." };
  }
  let res: Response;
  try {
    res = await fetch(`${resendBase()}/emails`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        // Resend drops a repeated request with the same key (24 h): a second click never sends twice.
        "Idempotency-Key": msg.idempotencyKey,
      },
      body: JSON.stringify({
        from: cfg.from,
        to: [msg.to],
        subject: msg.subject,
        text: msg.text,
        ...(cfg.replyTo ? { reply_to: cfg.replyTo } : {}),
        tags: [{ name: "report", value: msg.reportId.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 256) }],
      }),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
  } catch {
    return { ok: false, status: 502, error: "Resend did not answer." };
  }
  const body = (await res.json().catch(() => null)) as { id?: string; message?: string; name?: string } | null;
  if (!res.ok || !body?.id) {
    return { ok: false, status: 502, error: `Resend refused the message: ${body?.message ?? body?.name ?? res.status}` };
  }
  return { ok: true, id: body.id };
}

/** Base URL for links in e-mails: PUBLIC_BASE_URL, else the deployment's own address. */
export function siteUrl(requestOrigin?: string | null) {
  const env = process.env.PUBLIC_BASE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : null);
  return (env || requestOrigin || "http://localhost:3000").replace(/\/$/, "");
}
