// All user-facing wording that carries an honesty rule lives here (CLAUDE.md 11.2).
// Change a label here, not in a component.
import { plural } from "./format.ts";
import type { EmailReport } from "./contacts/email-input";
import type { Severity, Tier } from "./schemas";

export const APP_NAME = "CellLedger"; // provisional (CLAUDE.md section 12)
// User decision 2026-12-13: replaces "Open-Access Biomedical Literature & Cell-Line Integrity Watch"
// (the data is mostly journal articles, preprints are checked on request; the scan is periodic, not a live watch).
export const SUBTITLE = "Open-Access Literature Integrity Auditor (Journals & Preprints)";

export const KEY_PHRASE = "After the headlines";
export const KEY_SENTENCE = "Build for a problem that left the news but never really got solved.";

export const OPENALEX_LABEL = "bibliographic attention, not confirmed reuse";

/** Label of the disclosure that holds traceability notes (sources, dates, queries), user decision 2026-12-13.
 *  Honesty caveats tied to a number stay visible; only "where it comes from" notes go behind it. */
export const SOURCES_TOGGLE = "Sources & method";

// Citation exposure line at the top of a report (OpenAlex cited_by_count of the paper itself).
export const CITATION_EXPOSURE = {
  title: "Citation exposure (OpenAlex)",
  // No count is ever shown as 0 when OpenAlex could not be read.
  status: {
    not_indexed: "not found in OpenAlex",
    no_identifier: "no DOI, PMID or PMCID to look up",
    unavailable: "OpenAlex unavailable at scan time",
    missing: "not looked up yet",
  } as Record<string, string>,
  coverage: (c: { total: number; found: number; zero: number; median: number | null; max: number | null }) =>
    `Measured on the ${c.total} published reports: ${c.found} found in OpenAlex, ${c.zero} cited by no paper yet, ` +
    `median ${c.median ?? "n/a"}, maximum ${c.max ?? "n/a"}.`,
};

export const TIER: Record<Tier, { short: string; long: string; advice: string }> = {
  CRITICAL_NO_STOCK: {
    short: "Critical",
    long: "ICLAC v14 Table 1: no authentic stock is known",
    advice: "No authentic stock of this line is known to exist. Results cannot be attributed to the claimed cell type.",
  },
  ACTIONABLE_REPLACEMENT: {
    short: "Repairable",
    long: "ICLAC v14 Table 2: an authentic stock exists",
    advice: "Some stocks are misidentified, but an authenticated stock exists. Check the source of the cells used.",
  },
  // Label confirmed by the user on 2026-12-12 (human-request.md B2).
  CELLOSAURUS_CONTAMINATED: {
    short: "Flagged by Cellosaurus",
    long: "Flagged by Cellosaurus v57.0 (not in ICLAC v14 Register)",
    advice: "Cellosaurus flags this line as contaminated or misidentified. It is not in the ICLAC v14 register.",
  },
  // Added 2026-12-13 (user decision). Source: Oste DJ et al., Int J Cancer 2024, doi 10.1002/ijc.34995.
  NON_VERIFIABLE: {
    short: "Non-verifiable",
    long: "Non-verifiable identifier (Oste et al. 2024): no established cell line is known under this name",
    advice: "No publication describes how a line of this name was established, and no cell bank or database lists it. Check what the cells really are (STR profile) and how the name was spelled.",
  },
};

export const FLAG: Record<string, string> = {
  // Confirmed by the user on 2026-12-12 (human-request.md B2). Internal flag name stays IMPOSSIBLE_STR_CLAIM.
  IMPOSSIBLE_STR_CLAIM: "Contradiction to verify: ICLAC Table 1 line (no authentic stock) + STR authentication claimed",
  HOMONYM_VERIFY_ID: "Name shared with another cell line: verify the Cellosaurus accession",
  FALSE_POSITIVE_AVOIDED: "Named in a critical context (e.g. excluded or known to be misidentified): not counted",
  // Engine v3 (docs/ENGINE_V3.md). A use stays a use when the authors name the problem (user decision 2026-12-13).
  ACKNOWLEDGED_BY_AUTHORS: "The authors say this line is misidentified or contaminated, and still use it in this work",
  DATA_ONLY_MENTION: "Named as data (a dataset, a database or a computational model), not as cells grown in the lab: not counted",
  STUDIED_NOT_USED: "Named inside a literature search (studied, not used): not counted",
};

/** Why a finding is not counted: the most specific engine reason first. */
export const notCountedReason = (flags: string[]) =>
  flags.includes("DATA_ONLY_MENTION") ? FLAG.DATA_ONLY_MENTION
    : flags.includes("STUDIED_NOT_USED") ? FLAG.STUDIED_NOT_USED
    : FLAG.FALSE_POSITIVE_AVOIDED;

export const STR_SCOPE = {
  local: "The claim is within two sentences of the cell line name.",
  paper_wide: "The claim is elsewhere in Methods, not next to the cell line name.",
};

// Europe PMC gives no server for journal articles (SRC:MED); preprints carry bioRxiv / medRxiv.
export const sourceLabel = (server: string | null | undefined) => server || "Journal article";

// How a study entered the scan (reports.json `selection`). Targeted ones were searched by line name,
// so they are not a random sample: keep the distinction visible.
export const SELECTION = {
  general: "General scan",
  targeted: "Targeted search by line name",
  weekly: "Weekly automatic scan",
};

export const SEVERITY: Record<Severity, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  info: "Not counted",
  none: "Nothing flagged",
};

export const STATUS = {
  detected: "Detected",
  // Only shown when an e-mail was actually sent after human review (CLAUDE.md section 12).
  contacted: "Contacted",
};

export const METHODS_STATUS: Record<string, string> = {
  ok: "Methods section read",
  no_methods_section: "No Methods section found: not scanned",
};

export const SOURCES = {
  europepmc: { name: "Europe PMC", url: "https://europepmc.org/" },
  cellosaurus: { name: "Cellosaurus", url: "https://www.cellosaurus.org/" },
  iclac: { name: "ICLAC Register v14", url: "https://iclac.org/databases/cross-contaminations/" },
  openalex: { name: "OpenAlex", url: "https://openalex.org/" },
};

export const REPO_URL = "https://github.com/Quantix-eng/cellledger";

/** Official attribution, wording chosen by the user on 2026-12-12 (human-request.md A1). Also in README.md. */
// AI tools declared as the contest rules require (user statement, 2026-12-13). Shown in the footer and /methodology.
export const AI_DISCLOSURE =
  "AI tools used: Claude Code (Anthropic: Opus, Sonnet, Haiku) for architecture, Python and Next.js code, regression tests and critical review; Gemini and Perplexity for initial literature search, weakness audit and the demo script; ElevenLabs for the English voice-over of the demo video. No AI model decides a flag: detection is deterministic rule-based matching on the Methods section.";

// Author e-mail is draft-only on purpose (user decision 2026-12-13).
export const DRAFT_ONLY_NOTE =
  "Author e-mail is draft-only by design (human-in-the-loop): CellLedger never sends e-mail automatically. A person reads the paper and sends a polite draft themselves, to avoid automated spam.";

export const DATA_ATTRIBUTION =
  "Cell line data derived from Cellosaurus (CC BY 4.0) and cross-referenced with the ICLAC Register of Misidentified Cell Lines v14 (https://iclac.org/databases/cross-contaminations/), licensed under CC BY-NC-ND 4.0.";

// Tier NON_VERIFIABLE entries carry "NV_<name>", not a Cellosaurus accession: no Cellosaurus record exists,
// so their link goes to the source that lists them (Oste et al. 2024).
export const NV_SOURCE_URL = "https://doi.org/10.1002/ijc.34995";
export const isCellosaurusAc = (ac: string) => /^CVCL_/.test(ac);
export const cellosaurusUrl = (ac: string) =>
  isCellosaurusAc(ac) ? `https://www.cellosaurus.org/${encodeURIComponent(ac)}` : NV_SOURCE_URL;
/** "Cellosaurus CVCL_0001, https://..." in plain-text drafts; the source instead for a non-verifiable identifier. */
export const lineRefText = (ac: string) =>
  isCellosaurusAc(ac)
    ? `Cellosaurus ${ac}, ${cellosaurusUrl(ac)}`
    : `non-verifiable identifier, Oste et al. 2024, ${NV_SOURCE_URL}`;
export const NV_EVIDENCE = {
  eyebrow: "Why it is flagged",
  text: "Oste et al. (Int J Cancer 2024) found papers using this identifier as a real cell line, but no publication describing how it was established, and the cell banks named as sources do not list it. It is not in Cellosaurus.",
  link: "Read the study (doi 10.1002/ijc.34995)",
};
export const recordLabel = (ac: string) => (isCellosaurusAc(ac) ? "Cellosaurus accession" : "Source listing it");
export const pubmedUrl = (pmid: string) => `https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(pmid)}/`;
// Europe PMC ids: PPR... for preprints, a bare PMID for journal articles (SRC:MED), PMC... otherwise.
export const europepmcUrl = (id: string) => {
  const src = /^PPR/i.test(id) ? "PPR" : /^PMC/i.test(id) ? "PMC" : "MED";
  return `https://europepmc.org/article/${src}/${encodeURIComponent(id)}`;
};

// ---------------------------------------------------------------------------------------------
// Report page (/report/[id]). Read top to bottom: verdict, what to do, evidence, sources.

export const docTypeLabel = (r: { server?: string | null; doc_type?: string | null }) =>
  r.doc_type === "uploaded_pdf" ? "Uploaded PDF"
  : r.server ? `${r.server} preprint` : r.doc_type === "preprint" ? "Preprint" : "Journal article";

// Reports a visitor asked for (origin on_demand / on_demand_pdf). Not part of the scan, not human-reviewed.
export const ON_DEMAND = {
  badge: "On request",
  publicNotice:
    "Checked on request. This report was produced automatically when a visitor submitted this paper. It is not part of the scheduled scan and no person has reviewed it.",
  pdfBadge: "Private PDF report",
  pdfNotice:
    "Private report from an uploaded PDF. Only the Methods text read in your browser was analysed; the PDF itself was never uploaded. The text cannot be verified against the published paper, so this report is not listed in the ledger. Anyone with this link can open it. It is deleted after 30 days.",
  checkedOn: "Checked on",
  // Where the analysed text came from (on-demand reports only)
  pdfSourceBadge: (server: string) => `Source: ${server} PDF (auto-extracted)`,
  pdfSourceNotice: (server: string) =>
    `The Methods text was extracted automatically from the public ${server} PDF of this preprint, because it has no full text in PubMed Central or Europe PMC. The PDF was read in memory and not stored. Extraction from a PDF can split words or lines. The precision shown on the Method page was measured on Methods sections read from XML full text, not from PDFs.`,
  publishedBadge: "Published version analyzed (via PMC)",
  publishedNotice: (preprintDoi: string) =>
    `You submitted the preprint ${preprintDoi}. Its published version is in PubMed Central, so that version was analysed instead. Its Methods may differ from the preprint's.`,
  textSource: "Text read from",
  submittedPreprint: "Submitted preprint",
  publishedVersion: "Published version",
};

/** "bioRxiv" for "bioRxiv PDF", null when the text did not come from a PDF. */
export const pdfServer = (r: { fulltext_source?: string | null }) =>
  r.fulltext_source && / PDF$/.test(r.fulltext_source) ? r.fulltext_source.replace(/ PDF$/, "") : null;

export const REPORT = {
  eyebrow: "Cell-line integrity report",
  intro:
    "CellLedger read the Methods section of this paper and compared every cell line it names with the ICLAC v14 register and Cellosaurus.",
  back: "All detected papers",
  caveat:
    "A name in Methods is not proof that the misidentified stock was used. It is a lead for a human to check.",
  nextTitle: "What you can do",
  findingsTitle: "Flagged cell lines",
  notCountedTitle: "Named but not counted",
  notCountedIntro: "These lines are named only to exclude or criticise them. They do not count against the paper.",
  howFound: "How it entered the scan",
  targetedNote: (line: string) => `Searched for ${line} by name: not part of the general sample.`,
  // The general sample takes Europe PMC's top-ranked results per month (meta.limitations): never call it random.
  generalNote: "General sample: Europe PMC's top-ranked open-access papers per month (not a uniform random sample).",
  weeklyNote: (date: string) => `Found by the weekly automatic scan of ${date}. Not human-reviewed and not used in any statistic.`,
  glance: { lines: "Flagged lines", verify: "Points to verify", sentences: "Methods sentences read" },
  howToRead: [
    "Only the Methods section is read: not the abstract, results or discussion.",
    "A line is counted only with cell-line evidence next to its name (supplier, RRID, the word “cells”, a list of cell lines).",
    "Each finding quotes the exact sentence, so you can check it in the paper.",
  ],
};

/** One-sentence verdict, built from the most severe finding (findings are sorted by severity). */
export function verdictHeadline(
  r: { severity: Severity; methods_status: string },
  counted: { cell_line: string; tier: Tier }[],
) {
  if (r.methods_status !== "ok") return "Not scanned: no Methods section was found in the full text.";
  if (r.severity === "none") return "No misidentified or contaminated cell line found in the Methods.";
  if (!counted.length) return "A misidentified cell line is named, but only to exclude or criticise it.";
  const [top, ...rest] = counted;
  const what: Record<Tier, string> = {
    CRITICAL_NO_STOCK: "a misidentified cell line with no authentic stock",
    ACTIONABLE_REPLACEMENT: "a cell line with misidentified stocks in circulation",
    CELLOSAURUS_CONTAMINATED: "a line flagged as contaminated by Cellosaurus",
    NON_VERIFIABLE: "an identifier that matches no established cell line (Oste et al. 2024)",
  };
  // "named", not "used": a name in Methods is a lead, not proof of the stock used.
  const more = rest.length ? ` ${rest.length === 1 ? "One other flagged line is" : `${rest.length} other flagged lines are`} named too.` : "";
  return `${top.cell_line} is named in the Methods: ${what[top.tier]}.${more}`;
}

export function verdictDetail(r: { severity: Severity; methods_status: string }, sentences?: number) {
  if (r.methods_status !== "ok") return "Without a Methods section there is nothing to check. This is not a clean result.";
  if (r.severity === "none")
    return `Checked ${sentences ? plural(sentences, "Methods sentence") + " " : ""}against ICLAC v14 (Tables 1 and 2) and Cellosaurus. A clean result covers only the text we could read.`;
  if (r.severity === "info") return "Nothing is counted against this paper.";
  return null;
}

// Why a name was read as a cell line (detector evidence_type).
export const EVIDENCE_TYPE: Record<string, string> = {
  rrid: "RRID given",
  source: "supplier or cell bank named",
  cell_noun: "followed by “cells”",
  list_intro: "in a list introduced as cell lines",
  list: "in a list of cell lines",
  table: "key resources table",
};

export const IDENTITY = {
  claimed: "Originally thought to be",
  actual: "Shown to be",
  source: "Cellosaurus",
  viaParent: (p: string) => `Through its parent line ${p}.`,
};

// Three readers, three next steps. Shown only when at least one line is counted.
export const NEXT_STEPS = {
  reader: {
    title: "Reading or reviewing this paper",
    body: "Open the Methods and check the quoted sentences. Ask the authors which stock was used and whether it was authenticated.",
  },
  author: {
    title: "Author of this paper",
    body: "Compare your STR profile with the Cellosaurus reference. The draft below lists the evidence; nothing is sent.",
  },
  lab: {
    title: "Working with this cell line",
    stock: "An authentic stock exists. Order from the bank and authenticate on arrival.",
    noStock: "No authentic stock exists worldwide — consider replacing this model with a verified cell line of your target tissue.",
    other: "Check the Cellosaurus entry and authenticate your vials by STR before use.",
  },
};

export const VERIFY = {
  title: "To verify",
  strShort: "Contradiction to verify:",
  strShortBody: "the Methods also claim STR authentication for this line.",
  str: "The Methods claim STR authentication, but no authentic stock of this line is known.",
  strCaveat: "Authors may also use STR to reveal a contamination: read the context before concluding.",
  candidates: (alias: string) => `“${alias}” can mean more than one line in the register. Check the supplier and catalogue number in the paper:`,
  homonym: "This name is also used by a line outside the register. Check the Cellosaurus accession:",
};

/** Shown next to every copy-only draft. Figures: data/validation_metrics.json (held-out, human-labelled). */
export const DRAFT_WARNING = {
  title: "Before you send this draft",
  body:
    "CellLedger never sends e-mail. About 8 detections in 100 are false positives (precision 35/38, 92%, 95% interval 79-97%, one labeller, not blind), and only 1 of 2 STR contradictions was confirmed. Read the paper's Methods before you contact anyone.",
  sourceLabel: "How this was measured",
  sourceHref: "/methodology",
};

/** Plain-text e-mail draft for the authors. Copied to the clipboard only; never sent by the app. */
export function selfAuditDraft(
  r: { title?: string | null; doi?: string | null },
  lines: {
    cell_line: string;
    ac: string;
    tier: Tier;
    cellosaurus_evidence?: string | null;
    str_claim?: { sentence: string } | null;
  }[],
) {
  const ref = `“${(r.title ?? "your paper").replace(/<[^>]+>/g, "")}”${r.doi ? ` (https://doi.org/${r.doi})` : ""}`;
  const body = lines
    .map((f) => {
      const parts = [
        `- ${f.cell_line} (${lineRefText(f.ac)}): ${TIER[f.tier].long}.`,
        f.cellosaurus_evidence ? `  Cellosaurus: ${f.cellosaurus_evidence}` : "",
        f.str_claim ? `  Your Methods state: “${f.str_claim.sentence}” If an STR profile is available, comparing it with the Cellosaurus reference would settle the identity of the cells used.` : "",
      ];
      return parts.filter(Boolean).join("\n");
    })
    .join("\n");
  return [
    "Dear authors,",
    "",
    `While reading the Methods of ${ref}, I noticed that it names the following cell line(s), which public registers list as misidentified or contaminated:`,
    "",
    body,
    "",
    "This comes from an automated text match, not from a test of your cells. The cells you used may have been checked already, or the issue may be addressed elsewhere. If so, a short note in the paper would help readers.",
    "",
    "Sources: ICLAC Register of Misidentified Cell Lines v14 (https://iclac.org/databases/cross-contaminations/), Cellosaurus (https://www.cellosaurus.org/).",
    "",
    "Kind regards,",
    "[Your name]",
  ].join("\n");
}

// ---------------------------------------------------------------------------------------------
// Author notification e-mail (admin, sent through Resend after a person reviewed the case).
// Formal and factual. Built from the report only, so the server can rebuild exactly what the
// reviewer saw. Bump the version whenever the wording changes: it is stored with every send.

export const EMAIL_TEMPLATE_VERSION = "author-email-v1";

const shortTitle = (t: string) => (t.length > 90 ? `${t.slice(0, 89).trimEnd()}…` : t);

export function authorNotificationEmail(
  r: EmailReport,
  opts: { recipientName: string | null; reportUrl: string; siteUrl: string; signature: string },
) {
  const lines = r.lines.map((l, i) => {
    const parts = [
      `${i + 1}. ${l.cell_line} (${lineRefText(l.ac)})`,
      `   Register status: ${TIER[l.tier].long}.`,
      l.cellosaurus_note ? `   Cellosaurus note: “${l.cellosaurus_note}”` : "",
      l.sentence ? `   Sentence in your Methods: “${l.sentence}”` : "",
      l.tier === "ACTIONABLE_REPLACEMENT" && l.stock.length
        ? `   An authenticated stock is listed by ICLAC at: ${l.stock.join(", ")}.`
        : "",
      l.str_sentence
        ? `   Your Methods also report STR authentication: “${l.str_sentence}” As no authentic stock of this line is known, this is a contradiction to verify: comparing your STR profile with the Cellosaurus reference would settle the identity of the cells used.`
        : "",
    ];
    return parts.filter(Boolean).join("\n");
  });
  const subject = `Note on cell line identity in “${shortTitle(r.title)}”`;
  const text = [
    `Dear ${opts.recipientName || "authors"},`,
    "",
    `I am writing on behalf of ${APP_NAME}, a free and open tool that reads the Methods sections of recent open-access biomedical papers and compares the cell lines they name with two public registers: the ICLAC Register of Misidentified Cell Lines (v14) and Cellosaurus.`,
    "",
    "The Methods section of your paper",
    `“${r.title}”${r.article_url ? `\n${r.article_url}` : ""}`,
    `names the following cell line${r.lines.length > 1 ? "s" : ""}, which ${r.lines.length > 1 ? "are" : "is"} listed as misidentified or contaminated:`,
    "",
    lines.join("\n\n"),
    "",
    "What this is, and what it is not:",
    "- An automated text match, reviewed by a person before this message was sent. It is not a test of your cells.",
    "- The cells you used may already have been authenticated, or the point may be addressed elsewhere in the paper. In that case no action is needed; a short note in the paper can help readers.",
    "- If your study used the line for its actual identity as described above, the match may only concern the name; stating that identity in the paper helps readers.",
    "",
    "The full report, free and with every source, is here:",
    opts.reportUrl,
    "",
    "Sources:",
    `- ICLAC Register of Misidentified Cell Lines v14: ${SOURCES.iclac.url}`,
    `- Cellosaurus: ${SOURCES.cellosaurus.url}`,
    "",
    "You receive this message because your address is given for correspondence in this paper. It is a one-time message: we will not write again about this paper. To ask us not to contact you in the future, reply to this e-mail.",
    "",
    "Kind regards,",
    opts.signature,
    `${APP_NAME}: ${SUBTITLE}`,
    opts.siteUrl,
  ].join("\n");
  return { subject, text };
}

// ---------------------------------------------------------------------------------------------
// Admin dashboard (/admin). Wording for the reviewer, never shown to the public.

export const DISMISS_REASONS: Record<string, string> = {
  false_positive: "False positive: the name is not the listed cell line",
  criticised: "The paper already discusses or excludes the line",
  no_contact: "No usable contact address",
  other: "Other reason (not contacted)",
};

export const CANDIDATE_SOURCE: Record<string, string> = {
  corresponding_author: "Corresponding author",
  corresponding_note: "Correspondence note",
  contributor_info: "Contributor information (Europe PMC)",
  author_notes: "Author notes",
  author: "Author (not marked corresponding)",
  front_text: "Address in the article front matter",
  manual: "Entered by the reviewer",
};

export const ADMIN = {
  title: "Admin dashboard",
  intro:
    "Review each detected study, then prepare one factual e-mail draft for its authors. CellLedger never sends e-mail: you copy the draft and send it yourself, after checking the paper.",
  tabs: { todo: "To contact", sent: "Contacted", dismissed: "Dismissed" },
  empty: { todo: "No study left to review.", sent: "No e-mail sent yet.", dismissed: "No study dismissed." },
  search: "Search title, cell line or DOI",
  severity: "Severity",
  anySeverity: "Any severity",
  logout: "Log out",
  viewReport: "View report",
  send: "Prepare e-mail draft",
  dismiss: "Dismiss",
  restore: "Restore",
  lookupAll: "Look up all contacts",
  lookupAllHint: "Europe PMC can take up to 40 s per paper. Results are kept for 30 days.",
  sentOn: (date: string, to: string) => `Sent ${date} to ${to}`,
  testOn: (date: string) => `Test e-mail sent ${date} (not counted as contacted)`,
  mode: {
    off: "E-mail sending is disabled on CellLedger (decision of 2026-12-13). The dashboard prepares a draft that you copy and send from your own mailbox, after reading the paper.",
    test: "Test mode: every e-mail goes to the Resend test inbox (delivered@resend.dev), not to the authors. Set MAIL_LIVE=1 on the server to send for real.",
    live: "Live mode: confirmed e-mails go to the authors.",
  },
  store: {
    redis: null as string | null,
    "local-file": "Local development store (data/raw/admin_contacts.local.json). On Vercel, add Upstash Redis.",
    none: "No contact store configured: add Upstash Redis to the Vercel project. Sending is disabled.",
  },
  login: {
    title: "Admin log in",
    intro: "For the CellLedger reviewers. The password is checked on the server.",
    username: "Username",
    password: "Password",
    submit: "Log in",
    wrong: "Wrong password.",
    blocked: "Too many failed attempts. Try again in 15 minutes.",
  },
  dialog: {
    title: "Prepare an e-mail draft for the authors",
    recipient: "Recipient",
    lookingUp: "Reading the paper's correspondence details on Europe PMC. This can take up to 40 s.",
    other: "Another address",
    otherPlaceholder: "name@institution.org",
    from: "From",
    replyTo: "Reply-to",
    to: "To",
    testTo: (intended: string) => `delivered@resend.dev (test mode; intended recipient: ${intended || "none chosen"})`,
    subject: "Subject",
    detected: "Detected sentence to review",
    confirm:
      "I have read the detected sentence in the paper's Methods and I confirm this detection is correct.",
    copy: "Copy the draft",
    copied: "Draft copied. Paste it into your own mailbox: nothing was sent from this site.",
    copyFailed: "Copy failed. Select the text in the preview instead.",
    cancel: "Cancel",
    submit: "Confirm and send",
    sending: "Sending…",
    sent: "E-mail sent.",
    testSent: "Test e-mail sent to the Resend test inbox.",
    retry: "Try again",
  },
  lookup: {
    ok: null as string | null,
    none_found: "No address found in the paper's front matter. Enter one from the article page.",
    no_fulltext_id: "This paper has no Europe PMC full text id. Enter an address from the article page.",
    timeout: "Europe PMC did not answer in time. Try again, or enter an address from the article page.",
    unavailable: "Europe PMC could not provide the full text. Enter an address from the article page.",
  } as Record<string, string | null>,
  errors: {
    unknownReport: "This study is not in the current scan.",
    badReason: "Choose a reason.",
    alreadySent: "An e-mail was already sent for this study.",
    store: "The contact store could not be updated.",
    notConfirmed: "Confirm that you reviewed the detection.",
    badEmail: "Enter a valid e-mail address.",
    staleText: "The e-mail text changed since the preview. Close and open the dialog again.",
    busy: "This study is being sent from another tab. Wait a minute and reload.",
    mailDisabled: "E-mail sending is disabled on CellLedger. Copy the draft and send it from your own mailbox.",
    mailConfig: "Sending is not configured on the server (RESEND_API_KEY or MAIL_FROM missing).",
    origin: "Request refused: it did not come from this site.",
  },
};

// Admin sandbox (/admin/sandbox): the post-login dashboard on the real scan, with every action
// simulated in the browser. No session, no store, no e-mail, no API call.
export const SANDBOX = {
  enter: "View demo",
  enterHint: "Try the reviewer dashboard in a sandbox: no password, nothing is saved or sent.",
  badge: "Sandbox",
  banner: "Demo mode: actions are simulated in this tab. Nothing is saved and no e-mail is sent.",
  login: "Log in",
  exit: "Exit sandbox",
  intro:
    "This is the reviewer dashboard on the real scan, in a sandbox. Dismiss, restore and contact look-up are simulated in this browser tab only. CellLedger never sends e-mail: the dialog prepares a draft to copy.",
  lookupAllHint: "Simulated in the sandbox: no request is made to Europe PMC.",
  candidate: { email: "corresponding.author@example.org", name: "A. Example" },
  candidateNote: "Example address (example.org is reserved and never receives mail). The real dashboard reads the paper's correspondence details on Europe PMC.",
  from: "CellLedger <noreply@example.org> (sandbox)",
  to: (intended: string) => `${intended || "none chosen"} (simulated: nothing is sent)`,
  submit: "Confirm and send (simulated)",
  sentToast: (to: string) => `Simulated send: the e-mail to ${to} was not sent. The study moves to "Contacted" in this tab only.`,
  dismissedToast: "Study dismissed (sandbox only).",
  restoredToast: "Study restored (sandbox only).",
  reset: "Reset sandbox",
  resetToast: "Sandbox reset.",
};

// ---------------------------------------------------------------------------------------------
// Cell line check (/cell-line-check). Pre-experiment lookup of one line in the merged register.

// Catalogue pages whose URL pattern was checked on 2026-12-12 (ATCC as Cellosaurus links it;
// DSMZ and JCRB by direct fetch). ECACC (404) and RIKEN (host unreachable) get no link: never guess one.
const BANK_URL: Record<string, (id: string) => string> = {
  ATCC: (id) => `https://www.atcc.org/products/${encodeURIComponent(id)}`,
  DSMZ: (id) => `https://www.dsmz.de/collection/catalogue/details/culture/${encodeURIComponent(id)}`,
  JCRB: (id) => `https://cellbank.nibn.go.jp/~cellbank/en/search_res_det.cgi?RNO=${encodeURIComponent(id)}`,
};
export const bankUrl = (bank: string, id: string) => BANK_URL[bank]?.(id) ?? null;
export const cellosaurusSearchUrl = (q: string) => `https://www.cellosaurus.org/search?query=${encodeURIComponent(q)}`;
export const doiUrl = (doi: string) => `https://doi.org/${doi}`;
export const LITERATURE_COUNTS_URL = `${REPO_URL}/blob/main/data/literature_counts.json`;

/** "ICLAC v14 Table 1: ..." badges. Wording of Table 1 follows the register's own header. */
export const CELL_BADGE = {
  CRITICAL_NO_STOCK: "ICLAC Table 1: No authentic stock",
  ACTIONABLE_REPLACEMENT: "ICLAC Table 2: Authentic stock available",
  CELLOSAURUS_CONTAMINATED: (v: string) => `Flagged by Cellosaurus v${v} (not in ICLAC v14 Register)`,
  NON_VERIFIABLE: "Non-verifiable identifier (Oste et al. 2024)",
  notListed: (iclac: string, cello: string) => `Not listed in ICLAC v${iclac} or Cellosaurus v${cello}`,
};

export const CELL_CHECK = {
  eyebrow: "Pre-experiment check",
  title: "Cell line check",
  lead: "Before you order or use a cell line, see whether the ICLAC register or Cellosaurus lists it as misidentified, what it really is, and where an authentic stock can be found.",
  placeholder: "Cell line name, synonym, Cellosaurus AC or catalogue number (ATCC, DSMZ…)",
  label: "Cell line name, synonym, Cellosaurus accession or catalogue number",
  loading: "Loading the register…",
  scope: (n: number, iclac: string, cello: string) =>
    `${n.toLocaleString("en-US")} lines: ICLAC v${iclac} Tables 1 and 2, lines that Cellosaurus v${cello} marks Contaminated or Misidentified, and non-verifiable identifiers (Oste et al. 2024).`,
  scopeAll: (all: number, flagged: number, iclac: string, cello: string) =>
    `All ${all.toLocaleString("en-US")} cell lines of Cellosaurus v${cello}, of which ${flagged.toLocaleString("en-US")} are flagged (ICLAC v${iclac} Tables 1 and 2, Cellosaurus Contaminated / Misidentified, or non-verifiable identifiers).`,
  cleanUnavailable: "The full Cellosaurus list could not be loaded: only flagged lines can be checked right now.",
  examples: "Try:",
  quick: [
    { q: "SMMC-7721", label: "SMMC-7721", hint: "Table 1 · Critical" },
    { q: "BT-20", label: "BT-20", hint: "Table 2 · Stock available" },
    { q: "A549", label: "A549", hint: "Not flagged" },
  ],
  noSuggestion: "No line in the register starts with this. Press Enter to check it anyway.",
  several: (q: string) => `“${q}” matches several cell lines. Pick the one on your vial or order (check the accession):`,

  identityTitle: "Claimed versus actual identity",
  claimed: "Claimed identity",
  actual: "Actual identity",
  t2Claimed: "Claimed identity (authentic stock)",
  t2Actual: "Misidentified stocks are actually",
  contaminant: "Contaminating line",
  identityFromIclac: (v: string) => `Source: ICLAC Register v${v}.`,
  identityFromCellosaurus: "Source: the Cellosaurus “Problematic cell line” comment.",
  identityNotStated: "Neither register states the claimed and actual identity in a structured form. The Cellosaurus comment, as written:",
  noIdentity: "No identity comparison is recorded for this line.",
  unknown: "Unknown",
  record: (v: string) => `Cellosaurus v${v} record`,
  viaParent: "Derived from a parent line that is itself contaminated (Cellosaurus).",

  usageTitle: "What this line can and cannot support",
  invalidFor: "Invalid for",
  usableFor: "Potentially usable for",
  usageNote: "CellLedger guidance drawn from the register entry. It is not a rule published by ICLAC or Cellosaurus.",

  actionTitle: "Authentic stock",
  stockIntro: (v: string) => `ICLAC v${v} lists an authentic stock at:`,
  stockOrder: "Order from this bank and authenticate by STR profiling on arrival.",
  stockNoLink: "No verified link for this bank: see the Cellosaurus entry.",
  searchedIsStock: (s: string) => `${s}, the number you searched, is the authentic stock listed by ICLAC.`,
  searchedNotStock: (s: string) => `${s}, the number you searched, is not the authentic stock listed by ICLAC. Check where these vials came from.`,
  noStock: (v: string) =>
    `No authentic stock is known to the list contributors (ICLAC v${v}, Table 1). Every vial in circulation is expected to be the contaminating line.`,
  alternatives: (type: string) =>
    `To work on ${type}, choose another line of that type. CellLedger does not recommend a specific line: check that its own Cellosaurus entry has no “Problematic cell line” warning, and authenticate it.`,
  alternativesLink: (type: string) => `Search ${type} lines in Cellosaurus`,
  alternativesNone: "The claimed cell type is not recorded, so no search is suggested. Pick a line of your target type in Cellosaurus and check its entry.",
  cellosaurusOnly: (iclac: string) =>
    `This line is not in ICLAC v${iclac}, so no authentic stock is listed. Cellosaurus does not say whether one exists: read the entry before ordering.`,
  discontinued: "discontinued",

  evidenceTitle: "Evidence and affected studies",
  iclacEvidence: (v: string) => `ICLAC v${v}`,
  reportedBy: "Reported by",
  references: "References",
  noReference: "No PubMed ID in the register entry.",
  iclacNotes: "Notes: read them on the ICLAC register",
  cellosaurusEvidence: "Cellosaurus comment",
  exposureTitle: "Mentions in recent open-access literature",
  exposureTerm: (t: string) => `Full-text search for “${t}” only; other synonyms are not counted.`,
  exposureJournals: "open-access journal articles",
  exposurePreprints: "bioRxiv / medRxiv preprints",
  exposureCaveat: "Full-text mentions, not confirmed uses: a mention can be a citation or a critique.",
  exposureNone: "Not measured for this line: mention counts exist only for a few lines (L-02, SMMC-7721, BT-20...).",
  exposureQueries: "Exact queries",
  studiesTitle: "Papers in the CellLedger scan that name it",
  studiesNotCounted: "Named only to criticise or exclude it (not counted)",
  studiesNone: (date: string) => `No paper in the last scan (${date}) names this line in its Methods.`,
  studiesCaveat: "The scan covers a sample of recent open-access papers, not the whole literature. A paper missing here has not been cleared.",

  idsTitle: "Identifiers",
  cellosaurusAc: "Cellosaurus AC",
  iclacId: "ICLAC ID",
  status: "Cellosaurus status",
  synonyms: "Synonyms",
  catalogue: "Catalogue numbers",
  homonymOutside: "This name is also used by other Cellosaurus lines that are not flagged. Check the accession on your vial or order:",
  homonymInside: "Other register lines share one of these names:",

  notListedTitle: (q: string) => `“${q}” is not in the register`,
  notListedScope: (iclac: string, cello: string) =>
    `Not listed as misidentified or contaminated in ICLAC v${iclac} (Tables 1 and 2), and not marked Contaminated or Misidentified in Cellosaurus v${cello}.`,
  notListedCaveat:
    "This is not an authentication. Cellosaurus may still carry a weaker warning that this check leaves out (Possibly or Probably contaminated, Partially contaminated, Misclassified), the name may be spelled differently, and any culture can become contaminated in the lab.",
  notFoundBadge: (cello: string) => `Not found in Cellosaurus v${cello}`,
  notFoundTitle: (q: string) => `“${q}” matches no cell line`,
  notFoundScope: (n: number, cello: string) =>
    `No name, synonym, accession or catalogue number among the ${n.toLocaleString("en-US")} lines of Cellosaurus v${cello} starts with this. Check the spelling, or try the catalogue number on your vial.`,
  notFoundCaveat: "A line missing from Cellosaurus cannot be checked against any register. Authenticate it before use.",
  notListedStr: "Authenticate by STR profiling when the cells arrive and before you publish, and compare the profile with the Cellosaurus reference.",
  notListedLink: (q: string) => `Look up ${q} in Cellosaurus`,
  similar: "Similar names in the register:",
};

/** Two-column usage advice. Each item is plain text; nothing here is an ICLAC or Cellosaurus rule. */
export function usageAdvice(
  tier: Tier | null,
  o: { name: string; claimed: string | null; actual: string | null; stock: string | null },
): { invalid: string[]; usable: string[] } {
  const claimed = o.claimed ?? "the originally claimed cell type";
  const as = o.actual ? `its actual identity (${o.actual})` : "its actual identity";
  const generic = "Generic technical tests that do not depend on the tissue of origin (for example a basic cytotoxicity assay or a transfection control).";
  if (tier === "CRITICAL_NO_STOCK") {
    return {
      invalid: [
        `Any model of ${claimed}: results describe the contaminating line, not that tissue or cancer.`,
        "Markers, pathways or drug responses attributed to the claimed origin.",
        `Reporting it as ${o.name} without stating that it is misidentified.`,
      ],
      usable: [generic, `Only if reported under ${as}, and after STR profiling of your own vials.`],
    };
  }
  if (tier === "NON_VERIFIABLE") {
    return {
      invalid: [
        `Any conclusion attributed to a cell line called ${o.name}: no established line of this name is known.`,
        "Citing a cell bank as the source without a catalogue entry you can open.",
      ],
      usable: [
        "Only after STR profiling of your own vials, reported under the identity the profile shows (and the correct name if it was a misspelling).",
      ],
    };
  }
  if (tier === "ACTIONABLE_REPLACEMENT") {
    return {
      invalid: [
        `Work with a stock of unverified origin: some stocks in circulation are ${o.actual ?? "another line"}.`,
        `Conclusions about ${claimed} from cells that were not STR-matched to the reference.`,
      ],
      usable: [
        `Work on ${claimed} with cells from the authentic stock${o.stock ? ` (${o.stock})` : ""} and an STR profile that matches the Cellosaurus reference.`,
        `If your stock turns out to be misidentified: ${generic.charAt(0).toLowerCase()}${generic.slice(1, -1)}, reported under ${as}.`,
      ],
    };
  }
  if (tier === "CELLOSAURUS_CONTAMINATED") {
    return {
      invalid: [
        `Any model of ${claimed}, or of markers specific to it.`,
        "Treating it as an authenticated line: no authentic stock is listed.",
      ],
      usable: [generic, `Only if reported under ${as}, and after STR profiling of your own vials.`],
    };
  }
  return { invalid: [], usable: [] };
}

// Lines that are not flagged (Cellosaurus extract). Wording rule: the absence of a known problem is
// never presented as proof of identity.
export const CLEAN = {
  badge: (iclac: string, cello: string) => `Not flagged in ICLAC v${iclac} or Cellosaurus v${cello}`,
  badgeWarn: (cello: string, status: string) => `Cellosaurus v${cello} caution: ${status.length > 48 ? status.slice(0, 47) + "…" : status}`,
  badgeShort: "Not flagged",
  lead: "No known identity problem. This is not an authentication: check your own vials.",
  leadWarn: "Not in the ICLAC register, but Cellosaurus carries a weaker warning on this line (below). Read it before use.",
  record: (v: string) => `Cellosaurus v${v} record`,
  from: (site: string) => `from ${site.toLowerCase()}`,
  evidenceTitle: "Why no problem is known",
  evidenceTitleWarn: "What is known",
  notInIclac: (v: string) => `Not in ICLAC v${v} Tables 1 and 2 (lines known to be misidentified).`,
  withdrawn: (id: string) =>
    `Reviewed by ICLAC and withdrawn from the register (${id}, Table 3): initially believed to be misidentified, then shown not to be.`,
  noWarn: (v: string) => `No “Problematic cell line” comment in Cellosaurus v${v}.`,
  warn: (v: string, status: string) => `Cellosaurus v${v} carries a weaker warning: ${status}.`,
  parentOk: "Derived from a parent line that is not flagged either:",
  parentFlagged: "Derived from a parent line that IS flagged. Check this line's own STR profile:",
  banks: (n: number) => `Distributed by ${n} cell bank${n === 1 ? "" : "s"} (below).`,
  noBank: "No cell bank in Cellosaurus distributes it: it comes from the originating laboratory.",
  caveat:
    "This is the absence of a known problem, not proof of identity: any vial can be mislabelled or contaminated. Compare the STR profile of your vials with the Cellosaurus reference, when one exists.",
  clastr: "Compare an STR profile (CLASTR)",
  entry: "Open the Cellosaurus entry",
  stockTitle: "Where to get a reference stock",
  stockIntro: "Cell banks that distribute this line, according to Cellosaurus:",
  stockAdvice: "Ask the bank for its certificate of analysis with the STR profile, and profile your vials on arrival.",
  stockNoLink: "no web page",
  discontinued: "No longer distributed",
  noStock: "No cell bank distributes this line. Ask the originating laboratory for an STR profile before use.",
  usage: (identity: string | null, warn: string | null) => ({
    invalid: [
      "Experiments with vials of unknown source that were never STR-profiled.",
      ...(identity ? [`Claims beyond its recorded identity (${identity}).`] : []),
      ...(warn ? [`Conclusions that depend on the point Cellosaurus flags: ${warn}.`] : []),
    ],
    usable: [
      identity
        ? `Models of ${identity}, once the STR profile of your vials matches the reference.`
        : "Its recorded use, once the STR profile of your vials matches the reference.",
      "Stocks ordered from a cell bank, with the certificate kept with your records.",
    ],
  }),
};
export const CLASTR_URL = "https://www.cellosaurus.org/str-search/";

// What the public ledger holds (methodology page). Numbers come from reports.json meta.human_review.
export const PUBLICATION = {
  title: "What is published",
  heldOut:
    "Only papers fetched after the detection rules were frozen are published. The papers used to write the rules (Incident 1) are kept out of the ledger and out of every statistic.",
  excluded: (n: number) =>
    `${plural(n, "detection")} removed after human review: the named line was not used as experimental material.`,
  strRemoved: (n: number) =>
    `${plural(n, "STR contradiction flag")} removed after human review: the paper did not claim STR authentication of the line.`,
  statsNote: "Precision and other measures are computed on the engine output before this review, so the review does not improve them.",
};

// Papers citing a report (public/descendants.json). A citation is never presented as a transfer of cells.
export const CITING = {
  title: "Papers citing this one",
  intro:
    "One level of citations, from OpenAlex. When a citing paper has open full text, the same engine reads its Methods section and checks for the line flagged here.",
  center: "This paper",
  zero: (year: string | null | undefined) =>
    `0 citations indexed in OpenAlex yet${year ? ` (published in ${year})` : ""}.`,
  zeroNote: "Recent papers have had little time to be cited. This section fills in at the next scan.",
  group: {
    same_line: { label: "Names the same line in its Methods", short: "Same line" },
    other_line: { label: "Names a different listed line in its Methods", short: "Other listed line" },
    no_listed_line: { label: "Methods read, no listed line", short: "No listed line" },
    not_read: { label: "Methods not read (no open full text, or no Methods section)", short: "Not read" },
  } as const,
  review: {
    pending: "Human review pending",
    confirmed: "Confirmed by human review",
    unsure: "Reviewer unsure",
    rejected: "Rejected by human review",
  } as const,
  caveat: "A citation is not a transfer of cells: two labs can buy the same line independently.",
  missing: "Citing papers have not been computed for this report yet.",
  loading: "Reading the Methods of the papers that cite this one. This takes about 10 to 30 seconds.",
  nothingFlagged: "No listed line was flagged in this paper, so its citing papers are not checked.",
  noOpenAlex: "This paper has no OpenAlex record at the time of the check, so its citing papers cannot be listed.",
  retry: "Try again",
  onRequest: (e: { listed?: number | null; citing_total?: number | null; read_limit?: number | null; date: string }) =>
    `Read on request on ${e.date}: OpenAlex lists ${e.citing_total ?? e.listed ?? 0} citing papers` +
    (e.citing_total && e.listed != null && e.listed < e.citing_total ? ` (the ${e.listed} most recent are shown)` : "") +
    `; the Methods of up to ${e.read_limit ?? 25} of them were read from NCBI PMC, most recent first. Not reviewed by a person.`,
  // Total from OpenAlex cited_by_count (same number as the sidebar); shown = papers listed in this section.
  citedBy: (total: number, shown: number) => `Cited by ${plural(total, "paper")} (showing ${shown.toLocaleString("en-US")} indexed below).`,
  unavailable: "OpenAlex could not be reached for this report at scan time.",
  invalid: "The citing-papers file could not be read, so nothing is shown.",
  source: (date: string) => `Citations: OpenAlex, retrieved ${date}. Full text: Europe PMC, Methods section only.`,
  funnelTitle: "Papers citing a flagged report",
};

// Home page trend chart (public/literature_trend.json).
export const TREND = {
  title: "Still in the literature years after the headlines",
  intro:
    "Europe PMC records that mention two HeLa-derived lines sold as liver cells, per 100,000 records published the same year.",
  label: "mentions, not confirmed uses",
  axis: "per 100,000 records",
  incomplete: (year: number, date: string) => `${year} incomplete (to ${date})`,
  excluded: (year: number, date: string) =>
    `${year} is not drawn: the year is incomplete (data to ${date}) and recent papers are still being indexed. Its counts are in the data table.`,
  table: "Show the data table",
  undercount: "HL-7702 is also sold as L-02; only the name HL-7702 is counted (L-02 has many homonyms), so that line is undercounted.",
};

// Prior work and other tools (/methodology). Sources checked on 2026-12-13 (user decision: add PCL_detector,
// Eckmann et al. 2025 and Babic et al. 2019). Tool descriptions for SciScore, Cell Line Verifier, Seek & Blastn
// and celltag come from CLAUDE.md section 10 (sources given by the user, human-request.md B1).
export const PRIOR_WORK = {
  title: "Prior work and other tools",
  lead:
    "CellLedger is not the first attempt. These tools and studies exist; the table says what each one checks and what CellLedger does differently.",
  head: ["Tool", "What it checks", "Difference with CellLedger"] as const,
  tools: [
    {
      name: "PCL_detector",
      url: "https://rrid.site/data/record/nlx_144509-1/SCR_027703/resolver?q=%2A",
      ref: "RRID:SCR_027703, Université Grenoble Alpes",
      what: "Problematic cell lines named in a text, found with a SciSpacy named-entity model. Its registry record cites a Cellosaurus dump of February 2021 and ICLAC version 10, and lists no validation data.",
      diff: "ICLAC v14 and Cellosaurus v57.0, Table 1 and Table 2 kept apart, a precision measured by a person on papers not used to write the rules, and a public watch of 2025-2026 papers.",
    },
    {
      name: "SciScore",
      url: "https://sciscore.com/",
      ref: "freemium, credit-based",
      what: "A rigor and transparency score for a manuscript, including how its resources (cell lines among them) are identified. Used by authors and journals before or at submission.",
      diff: "Free and open, and it focuses on one question: is a named line misidentified, and does an authentic stock exist?",
    },
    {
      name: "Cell Line Verifier",
      url: "https://cell-line-verifier.com/",
      ref: "non-commercial research tool",
      what: "The cell lines of one PDF, checked against Cellosaurus.",
      diff: "CellLedger also watches the published literature, quotes the Methods sentence, and tells whether the ICLAC register knows an authentic stock.",
    },
    {
      name: "Seek & Blastn",
      url: "https://doi.org/10.1371/journal.pone.0213266",
      ref: "nucleotide sequence checker",
      what: "Semi-automated check that the nucleotide sequence reagents of a paper target what the paper claims (Labbé C et al., PLoS ONE 2019).",
      diff: "Complementary: sequences there, cell-line identity here.",
    },
    {
      name: "celltag",
      url: "https://doi.org/10.64898/2026.11.27.769708",
      ref: "bioRxiv 2026",
      what: "Cell-line identity from raw sequencing files (FASTQ, BAM) at data deposit.",
      diff: "Works on data, not on manuscripts. CellLedger reads what the paper says.",
    },
  ],
  comparison: {
    text: "Eckmann P et al. (2025) compared 11 automated tools that check the rigor and transparency of published work, PCL_detector among them.",
    ref: "arXiv:2507.17991",
    url: "https://arxiv.org/abs/2507.17991",
  },
  studies: [
    {
      text: "Babic Z et al. text-mined the Methods sections of about two million PubMed Central papers and estimated that 8.6% of the unique cell-line names found were on the list of problematic cell lines, against 3.3% in the 634 papers that gave RRIDs. Their unit is a cell-line name, ours is a paper: the two figures cannot be compared directly.",
      ref: "eLife 2019;8:e41676",
      url: "https://doi.org/10.7554/eLife.41676",
    },
    {
      text: "Oste DJ et al. found 235 of 420 papers treating non-verifiable identifiers (such as HGC-7901 or MGC-823) as real cell lines, although no publication describes how these lines were established. CellLedger flags four of them that no database lists (“Non-verifiable identifier”); three others are already matched as Cellosaurus misspellings of ICLAC lines, and GSE-1 is left out because it is too close to GEO accession numbers.",
      ref: "Int J Cancer 2024, doi 10.1002/ijc.34995",
      url: "https://doi.org/10.1002/ijc.34995",
    },
    {
      text: "Horbach SPJM and Halffman W, “The ghosts of HeLa”: 32,755 articles reporting research with misidentified cells, and their citing literature.",
      ref: "PLoS ONE 2017;12(10):e0186281",
      url: "https://doi.org/10.1371/journal.pone.0186281",
    },
  ],
};

// Census card (home + /methodology). Numbers come only from public/census.json (scripts/census.py).
export const CENSUS = {
  title: "Still in use in 2025–2026",
  label: "engine count, lower bound",
  intro:
    "Every flagged cell line in our database was searched in the open-access papers of 2025 and 2026 indexed by PubMed Central, and the Methods of each paper were read by the same frozen engine.",
  main: (n: number) => `${n.toLocaleString("en-US")} papers name a flagged cell line as material in their Methods.`,
  table1: (n: number) =>
    `${n.toLocaleString("en-US")} of them name an ICLAC Table 1 line: no authentic stock of it is known to exist.`,
  pending:
    "A person is checking a random sample of these detections. Until that is done, this is the engine's count, not a confirmed one.",
  measured: (k: number, n: number, lo: number, hi: number) =>
    `A person checked ${n} detections drawn at random: ${k} confirmed (95% interval ${Math.round(lo * 100)}–${Math.round(hi * 100)}%).`,
  estimate: (lo: number, hi: number) =>
    `Estimated papers really using a flagged line: ${lo.toLocaleString("en-US")} to ${hi.toLocaleString("en-US")}.`,
  topTitle: "Most named lines",
  lowerBound:
    "A lower bound: papers outside the PMC open-access subset, preprints, and lines named only outside the Methods are not counted. A name in Methods is a lead, not proof that the stock used was contaminated.",
};

// ---------------------------------------------------------------------------------------------
// For editors & API (/editors, GET /api/v1/check). User decision 2026-12-13.
export const EDITORS = {
  nav: "Editors & API",
  eyebrow: "For editors, reviewers and research-integrity teams",
  title: "For editors & API",
  lead:
    "Check a submitted or published paper for misidentified cell lines in one request, or look up a cell line before it is ordered. The API returns the same diagnostic as the website, with its sources and caveats, as JSON.",
  tryTitle: "Try it",
  tryHint: "Runs the request below from this page and shows the JSON answer.",
  run: "Run",
  running: "Running…",
  copyCurl: "Copy curl",
  copied: "Copied",
  examples: {
    cell: "Cell line: SMMC-7721 (ICLAC Table 1)",
    stock: "Catalogue number: ATCC HTB-19 (BT-20, Table 2)",
    paper: "Paper already in the ledger (instant)",
  },
  refTitle: "Endpoint",
  params: [
    ["doi", "A DOI, e.g. 10.1097/cad.0000000000001829"],
    ["pmid", "A PubMed ID"],
    ["pmcid", "A PubMed Central ID, e.g. PMC5638414"],
    ["input", "Any paper link or identifier accepted by the check bar (publisher page with a DOI, Europe PMC, PubMed, bioRxiv)"],
    ["cell", "A cell line name, synonym, Cellosaurus accession (CVCL_...) or catalogue number (ATCC, DSMZ, ECACC, JCRB, RIKEN)"],
  ] as [string, string][],
  paramsNote: "Give exactly one parameter. GET only; any website may call it (CORS open).",
  fields: [
    ["verdict", "severity, the one-sentence headline, whether a Methods section was read"],
    ["findings[]", "line, Cellosaurus accession and link, ICLAC table, authentic stock, flags with their honest label, the exact Methods sentences"],
    ["report", "link to the Evidence Card, and whether the report was reviewed by a person (on-request and weekly reports are not)"],
    ["measured_precision", "the human-labelled precision of the engine, with its 95% interval"],
    ["caveats, sources", "what a detection does not prove; data sources and licences"],
  ] as [string, string][],
  limitsTitle: "Limits",
  limits: [
    "Papers already in the ledger and cell line look-ups answer at once and use no quota.",
    "A paper not seen before runs the engine (1-2 s for most PMC papers, up to 60 s for a preprint) and counts against the quotas of the check bar: 10 new analyses per hour per client, 300 per day for the whole site.",
    "A paper checked through the API is added to the public ledger, labelled \"On request, not human-reviewed\".",
    "Errors are JSON: {error, code, retryable}. Codes include invalid_input, not_found, not_indexed, no_open_fulltext, no_methods, quota, busy, upstream_slow.",
  ],
  honestyTitle: "Read this before you act on a result",
  honesty: [
    "A detection means the line is named in the Methods with cell-line evidence. It does not prove the stock used was contaminated: the authors may have authenticated it.",
    "Recall is not measured: an empty result is not a clean bill of health.",
    "A \"contradiction to verify\" (Table 1 line + STR claim) was confirmed in 1 of 2 labelled cases. Authors may have used STR to find the problem.",
    "CellLedger never contacts authors. Any message is yours to write, after reading the paper.",
  ],
  dataTitle: "Open data",
  dataLead: "Download the files the site and the API are built from. Cite the sources below when you reuse them.",
  downloads: [
    {
      href: "/reports.json",
      file: "reports.json",
      what: "The ledger of the offline scan (plus weekly additions): every flagged paper with its Methods sentences, and the measured precision.",
    },
    {
      href: "/data/cell_lines_db.json",
      file: "cell_lines_db.json",
      what: "The derived register: ICLAC v14 Tables 1 and 2 merged with Cellosaurus v57.0 lines flagged Contaminated or Misidentified, joined on the Cellosaurus accession.",
    },
  ],
  dataChanges:
    "Changes made: selection of Cellosaurus lines with the status Contaminated, Misidentified or Misidentified/contaminated; ICLAC Table 3 (withdrawn) and the free-text Notes column are not included; alias rules added for matching. The ICLAC-derived fields are factual extracts; the register itself is at iclac.org.",
  repo: "Source code and history",
};
