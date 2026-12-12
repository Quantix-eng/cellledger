// GET /api/admin/contact/[id]: what the confirmation dialog needs for one detected study.
// Contact candidates from the paper's Europe PMC XML (cached 30 days in the private store), the
// e-mail input, and the mail settings. Admin only. Addresses are never written to public/.
import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth/dal";
import { toEmailReport } from "@/lib/contacts/email-input";
import { lookupCandidates, type CandidateLookup } from "@/lib/contacts/europepmc";
import { cacheCandidates, cachedCandidates, getContact } from "@/lib/contacts/store";
import { ADMIN } from "@/lib/copy";
import { mailConfig, siteUrl, TEST_RECIPIENT } from "@/lib/mail/resend";
import { findReport, loadReports } from "@/lib/reports";

// Europe PMC full text took 10 to 40 s when measured (2026-12-12). 60 s is the Hobby maximum
// without Fluid compute; this route never runs a scan, it reads one XML file.
export const maxDuration = 60;

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return json({ error: "Log in to the admin dashboard first." }, 401);
  const { id } = await ctx.params;
  const r = loadReports();
  if (r.state !== "ok") return json({ error: "The scan file could not be read." }, 503);
  const report = findReport(r.data, decodeURIComponent(id));
  if (!report) return json({ error: ADMIN.errors.unknownReport }, 404);

  const refresh = new URL(req.url).searchParams.get("refresh") === "1";
  let lookup: CandidateLookup | null = null;
  let cached = false;
  let storeError: string | null = null;
  let contact = null;
  try {
    contact = await getContact(report.id);
    if (!refresh) {
      lookup = await cachedCandidates<CandidateLookup>(report.id);
      cached = Boolean(lookup);
    }
  } catch (e) {
    storeError = e instanceof Error ? e.message : ADMIN.errors.store;
  }
  if (!lookup) {
    lookup = await lookupCandidates(report);
    // Cache only definite answers; a timeout is worth retrying.
    if (!storeError && (lookup.status === "ok" || lookup.status === "none_found")) {
      await cacheCandidates(report.id, lookup).catch(() => {});
    }
  }

  const cfg = mailConfig();
  const site = siteUrl(new URL(req.url).origin);
  return json({
    lookup: { ...lookup, cached, message: ADMIN.lookup[lookup.status] ?? null },
    email: {
      report: toEmailReport(report),
      report_url: `${site}/report/${encodeURIComponent(report.id)}`,
      site_url: site,
      signature: cfg.signature,
    },
    mail: { enabled: cfg.enabled, ready: cfg.ready, live: cfg.live, from: cfg.from, reply_to: cfg.replyTo, test_recipient: TEST_RECIPIENT },
    contact,
    store_error: storeError,
  });
}
