// POST /api/admin/send: sends ONE reviewed e-mail for ONE detected study (CLAUDE.md: a person
// reviews and clicks send for each case). The browser only chooses the recipient: the server
// rebuilds the text from reports.json and refuses it if it differs from what was previewed.
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdmin, sameOrigin } from "@/lib/auth/dal";
import { cleanName, digest, toEmailReport } from "@/lib/contacts/email-input";
import { isEmail } from "@/lib/contacts/extract";
import { getContact, putContact, StoreUnavailable, withSendLock } from "@/lib/contacts/store";
import { ADMIN, authorNotificationEmail, EMAIL_TEMPLATE_VERSION } from "@/lib/copy";
import { SENDING_DISABLED } from "@/lib/mail/policy";
import { mailConfig, sendMail, siteUrl } from "@/lib/mail/resend";
import { findReport, loadReports } from "@/lib/reports";

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const body = z.object({
  id: z.string().min(1).max(64),
  to: z.string().trim().max(254),
  name: z.string().max(200).nullish(),
  recipient_source: z.enum(["extracted", "manual"]),
  reviewed: z.literal(true),
  digest: z.string().regex(/^[0-9a-f]{64}$/),
});

export async function POST(req: Request) {
  // User decision 2026-12-13: the site never sends e-mail. The reviewer copies the draft instead.
  if (SENDING_DISABLED) return json({ error: ADMIN.errors.mailDisabled, code: "sending_disabled" }, 410);
  if (!(await isAdmin())) return json({ error: "Log in to the admin dashboard first." }, 401);
  if (!(await sameOrigin())) return json({ error: ADMIN.errors.origin }, 403);

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const reviewed = parsed.error.issues.some((i) => i.path[0] === "reviewed");
    return json({ error: reviewed ? ADMIN.errors.notConfirmed : "Invalid request." }, 400);
  }
  const p = parsed.data;
  if (!isEmail(p.to)) return json({ error: ADMIN.errors.badEmail }, 400);

  const cfg = mailConfig();
  if (!cfg.enabled) return json({ error: ADMIN.errors.mailDisabled }, 503);
  if (!cfg.ready) return json({ error: ADMIN.errors.mailConfig }, 503);

  const r = loadReports();
  if (r.state !== "ok") return json({ error: "The scan file could not be read." }, 503);
  const report = findReport(r.data, p.id);
  if (!report) return json({ error: ADMIN.errors.unknownReport }, 404);

  const site = siteUrl(new URL(req.url).origin);
  const recipientName = cleanName(p.name);
  const email = authorNotificationEmail(toEmailReport(report), {
    recipientName,
    reportUrl: `${site}/report/${encodeURIComponent(report.id)}`,
    siteUrl: site,
    signature: cfg.signature,
  });
  if ((await digest(email.subject, email.text)) !== p.digest) return json({ error: ADMIN.errors.staleText }, 409);

  try {
    const result = await withSendLock(report.id, async () => {
      if ((await getContact(report.id))?.status === "sent") return { status: 409, body: { error: ADMIN.errors.alreadySent } };
      const sent = await sendMail({
        to: cfg.live ? p.to : cfg.testRecipient,
        subject: cfg.live ? email.subject : `[TEST] ${email.subject}`,
        text: email.text,
        // A real send has one key per study; test sends may repeat.
        idempotencyKey: cfg.live ? `cellledger-${report.id}` : `cellledger-test-${report.id}-${Date.now()}`,
        reportId: report.id,
      });
      if (!sent.ok) return { status: sent.status, body: { error: sent.error } };
      const record = {
        id: report.id,
        status: cfg.live ? ("sent" as const) : ("test" as const),
        to: p.to,
        to_name: recipientName,
        recipient_source: p.recipient_source,
        subject: email.subject,
        resend_id: sent.id,
        template_version: EMAIL_TEMPLATE_VERSION,
        at: new Date().toISOString(),
      };
      try {
        await putContact(record);
      } catch {
        // The e-mail left: say so plainly rather than report a failure that did not happen.
        return { status: 200, body: { ok: true, live: cfg.live, record, warning: "Sent, but the contact store could not record it." } };
      }
      return { status: 200, body: { ok: true, live: cfg.live, record } };
    });
    if (result === "locked") return json({ error: ADMIN.errors.busy }, 409);
    if (result.status === 200) {
      revalidatePath("/admin");
      revalidatePath("/");
    }
    return json(result.body, result.status);
  } catch (e) {
    if (e instanceof StoreUnavailable) return json({ error: e.message }, 503);
    return json({ error: "Unexpected error: nothing was recorded." }, 502);
  }
}
