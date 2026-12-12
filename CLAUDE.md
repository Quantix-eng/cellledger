# CellLedger — agent brief

Written for: AI coding agents working in this repo (Claude Code, parallel sub-agents). Read this whole file before you change anything.

## 1. What we are building

CellLedger is an open web tool that watches recent open-access biomedical literature (journal articles and bioRxiv/medRxiv preprints, 2025-2026, via Europe PMC) for use of misidentified or cross-contaminated cell lines, using the official ICLAC v14 register. It also audits a single paper on demand (DOI, PMID, or uploaded PDF) and gives lab staff a pre-order check on a cell line.
Subtitle: "Open-Access Biomedical Literature & Cell-Line Integrity Watch". Team decision 2026-12-12 after Incident 1: Europe PMC has full text for only about 7% of preprints, and the problematic lines appear mostly in journals (see `docs/INCIDENT_01_FAUX_POSITIFS.md`).

Problem (the "neglected" angle): contaminated cell lines made headlines around 2017, then left the news. The problem is still open. Example from our own sources: the contaminated liver line L-02 went from 263 papers (2022) to 666 (March 2025). Figures in this file are unverified until a source is attached (see section 10).

No public free tool combines three things in near real time: the ICLAC v14 register, the split between Table 1 (no authentic stock exists) and Table 2 (authentic stock exists), and checks on STR authentication claims.

## 2. Contest (BlindSpot Hackathon 2026)

- Kickoff: 1 PM ET, 2026-12-12 (18:00 GMT). Repo must be created after kickoff. Done: `Quantix-eng/cellledger`, first commit 2026-12-12 18:02 GMT.
- Submission deadline: 1 PM ET, 2026-12-13 (18:00 GMT). No late submissions.
- Key phrase: "After the headlines". The full sentence from the call: "Build for a problem that left the news but never really got solved." The project must connect to it explicitly, in the UI and in the video.
- Deliverables: public GitHub repo with full history; demo video, 2 minutes maximum (judges stop at 2:00), shareable link (unlisted YouTube is fine); written description; sources; list of AI tools used.
- Rules: only new work (after kickoff) is scored. Hiding old code disqualifies. AI tools are allowed and must be declared. Team of 1 to 4. No hardware.
- Judging, equally weighted pairs: (a) importance of the problem and its connection to the key phrase, plus neglectedness (justify with evidence that nobody is working on it); (b) does it work (a public deployed URL helps a lot); (c) honesty: claims must match evidence; (d) originality and execution count equally.
- Optional track: StarChart AI feedback prize. Separate, short feedback submitted in the form. Not code work.
- Judges test the deployed app. A partially working demo is judged as-is. Cite every source (papers, datasets, APIs).

## 3. Domain background (keep the terms exact)

- ICLAC register v14: a CSV with three tables.
  - Table 1 — no authentic stock exists anywhere. Flag `CRITICAL_NO_STOCK`.
  - Table 2 — an authentic stock exists. Flag `ACTIONABLE_REPLACEMENT`, display `Authentic Stock Location` (e.g. `ATCC (HTB-19)`).
  - Table 3 — withdrawn entries. Ignore completely.
- Cellosaurus: the cell-line database. Accession IDs look like `CVCL_XXXX`.
- STR profiling: short tandem repeat authentication. A paper that uses a Table 1 line AND claims STR authentication is contradictory. Flag `IMPOSSIBLE_STR_CLAIM`.
- OpenAlex `cited_by_count` measures bibliographic attention only. It does NOT prove reuse of the cells. Always label it "bibliographic attention, not confirmed reuse" (user decision 2026-12-12, replaces "citation attention"). On a report it is shown as "Citation exposure (OpenAlex): Cited by X papers (bibliographic attention, not confirmed reuse)", with the retrieval date.
- Other tools to compare against (research section only): ICLAC, Cellosaurus, SciScore (paid after submission), Seek & Blastn (DNA sequences), celltag (raw data), Cell Line Verifier.

## 4. Data

Decision of the team (2026-12-12). Two raw files, both kept OUT of the public repo (gitignored): `cellosaurus.obo.txt` (118 MB, v57.0) and `Cross-Contaminations_v14_distribution.xlsx` (the ICLAC register; it replaces the `iclac_v14.csv` of the first brief).

- Main base: Cellosaurus OBO, license CC BY 4.0 (stated in the file header). A derived extract may be redistributed with attribution and a "changes made" note.
- ICLAC v14 xlsx: read in memory only to classify. License reported by the team as CC BY-NC-ND: unverified, the file itself carries no license text. Never commit the raw file. Parse the sheets by their headers: 560 rows (Table 1), 48 (Table 2), 1 (Table 3), checked by the build script.
- Committed deliverable: `data/cell_lines_db.json` (`meta.schema_version` 2), built by `scripts/build_cell_lines_db.py`. Never edit it by hand.
- ICLAC fields carried (user decision 2026-12-12, "facts only"): table, registration ID, authentic stock, and `iclac_facts` (claimed/actual species and cell type, contaminating line + AC, reported by, reference PubMed IDs/DOIs). The free-text `Notes` column is NOT carried: the UI links to the register. Licence: CC BY-NC-ND 4.0 (iclac.org, confirmed by the user).
- Selection: Cellosaurus `Problematic cell line` with status exactly `Contaminated`, `Misidentified` or `Misidentified/contaminated`. Excluded: Partially/Probably/Possibly..., Misclassified, Retracted, anything else. Every ICLAC Table 1 and 2 line is kept even if Cellosaurus does not flag it. Table 3 is dropped entirely.
- Tiers: `CRITICAL_NO_STOCK` (ICLAC Table 1), `ACTIONABLE_REPLACEMENT` (ICLAC Table 2, show `Authentic Stock Location` only when it is a bank + catalogue number, never invent one), `CELLOSAURUS_CONTAMINATED` (flagged by Cellosaurus, absent from ICLAC v14 Table 1/2).
- `CELLOSAURUS_CONTAMINATED` is NOT "ahead of ICLAC". Most entries are derived from a contaminated parent line (`via_parent_line`) and most carry no PubMed evidence in the Cellosaurus comment. Say "listed by Cellosaurus, not in ICLAC v14", never "new discovery", unless a source proves it.
- Join key: `CVCL_` accession. Normalise with NFKC (full-width underscore `CVCL＿ZV94`) and split cells holding several ACs (`CVCL_1637 / CVCL_X507`; `CVCL_X507` does not exist in the OBO).
- Detection engine: `scripts/detector.py` (v2, rules frozen in commit `9ff0f42`). Do not loosen a rule without re-running the tuning set AND telling the user: precision is a public claim.
  - Alias modes come from the database: `off` (numbers only, descriptive phrases, misspelling or much more cited homonym, curated `HEK`), `strict` (5 characters or fewer, or a common English word: exact case + strong evidence), `normal`.
  - Every accepted mention needs cell-line evidence: RRID, a source (ATCC, cell bank, purchased from), a cell noun right after, a list introduced by "cell lines", or a key-resources table row. Every rejected candidate gets a written reason, counted in `reports.json`.
  - Homonyms: alias shared with a line outside the database -> `HOMONYM_VERIFY_ID`; several database lines -> `MULTIPLE_DB_CANDIDATES`; an RRID settles both.
  - Tuning set (`data/raw/tuning_cache.jsonl`) is never used for statistics. Held-out set: `data/raw/methods_cache.jsonl`.
- Only scan the Methods section: XML `<sec>` elements with `sec-type` or title matching `method`, `experimental`, `materials`. Not the abstract, not the discussion. A sentence that criticises the line (misidentified, ICLAC, avoid, not used...) is `FALSE_POSITIVE_AVOIDED`, severity `info`.
- `IMPOSSIBLE_STR_CLAIM`: Table 1 line + a positive STR/authentication claim in Methods (not negated). `scope: local` (within 2 sentences) gives `critical`, `paper_wide` gives `high`. It is a contradiction candidate for a human, not proof: a paper may have used STR to find the contamination.

## 5. Architecture

- Backend (Python 3): `scripts/audit_preprints.py`.
  - Europe PMC REST: journals `SRC:MED AND OPEN_ACCESS:Y AND HAS_FT:Y` + preprints `SRC:PPR AND OPEN_ACCESS:Y AND HAS_FT:Y` (bioRxiv, medRxiv), 2025–2026. Full text by PMCID / PPR id. bioRxiv's own XML is behind bot protection: never bypass it.
  - Single lookup by DOI or PMID.
  - PDF text extraction with `pypdf`.
  - OpenAlex lookup for `cited_by_count`.
  - Output: static `public/reports.json`. Vercel loads it instead of running scans on request. Serverless functions time out after about 10 seconds.
- Frontend: Next.js App Router + Tailwind, deployed on Vercel.
  - `/` — Preprint Watch Ledger (reads `public/reports.json`, severity filters, admin modal).
  - `/report/[id]` — Evidence Card.
  - Pre-experiment cell check (search a line, get the validity advice and the stock link).
  - Research and honesty section (comparison table, our manual metrics, limitations, AI disclosure).
  - Top banner shows the key phrase "After the headlines".
  - Three one-click demo buttons: a recent L-02 or SMMC-7721 case, a Table 2 line with stock (BT-20), and a clean paper / false positive avoided.
- Secrets: `ADMIN_PASSWORD`, `RESEND_API_KEY` in `.env` (gitignored). Never hard-code them. Resend emails are sent only after a human clicks "send" on a single reviewed case.

## 6. Priorities (build in this order)

Level 1 — core, required. Nothing else until these work end to end:

1. ICLAC parser with Table 1 / Table 2 split, Table 3 ignored, synonym and homonym handling.
2. Europe PMC scanner: fetch recent preprints, extract Methods, capture the exact matching sentence.
3. `IMPOSSIBLE_STR_CLAIM` detector.
4. Home page reading `public/reports.json`, with severity filters and the kickoff banner.
5. Three demo buttons.

Level 2 — differentiators:

6. Evidence Card at `/report/[id]`: exact quoted sentence with the cell line highlighted, claimed identity versus actual identity (e.g. "breast cancer" claimed, melanoma real), Cellosaurus AC link, and a "Copy Polite Self-Audit Draft" button (copy only, nothing is sent).
7. OpenAlex exposure count with the honest label.
8. Paper & PDF auditor (DOI, PMID, or upload).
9. Research and honesty section, with our measured precision and recall on 50 preprints.
10. Pre-experiment cell check: search by name OR catalogue number (ATCC, DSMZ, ECACC, JCRB, RIKEN). Shows the validity advice and the stock link (Table 2) or an alternative line (Table 1).
11. Admin panel on the home page (password from `.env`): review detections, then send a neutral author e-mail via Resend with one click. Human validation before every send. Only a reviewed case is sent.

Level 3 — only if ahead of schedule:

12. Extra polish on the Level 2 features (no new data sources).

Level 4 — video "next steps" only, do not build: browser extension, antibody and DNA-sequence checks, open editorial webhook.

Priority rule from the team: a working workflow beats a big idea that does not work.

## 7. Working rules for agents

- Never print full CSV or JSON files to the terminal. Inspect at most 5 lines.
- Never load a data file into your context (no full Read of a dataset, CSV, JSON, OBO, XLSX). Look only at the lines you need, or a small sample (`head`, `grep -m`, `awk`, a short script that prints aggregates). Large files (e.g. `cellosaurus.obo.txt`, 118 MB) are processed by scripts, never read by you.
- Human checks: whenever a step needs a person (manual labelling, a licence or legal decision, a fact to verify on a website, an account or key only the user holds), write it in `human-request.md` at the repo root instead of guessing. One entry per request: what to do, where (exact file and column), why it matters, how long it takes, and what it unblocks. Tick it off only when the user says it is done, and never fill in a human answer yourself (no self-labelling of validation data).
- Ask the user questions about the project whenever you have them. Also report problems and directions worth exploring on the concept itself (scope, claims, evidence, risks), not only implementation issues. Do not silently pick a default for a decision that changes the product.
- Never commit `.env`, keys, tokens, or private notes. The folder `~/Desktop/blindspot-PREP-PRIVE/` is outside the repo; do not copy from it into the repo without asking.
- Git: commit only new work with clear messages. Never rewrite history (no amend, rebase, force-push, filter-branch). The history is part of the submission.
- Git binary: use `/usr/bin/git` if the Homebrew one fails. The auto-sync script already sets this.
- Auto-sync: a terminal loop commits and pushes every 15 minutes. Do not stop it without a reason.
- Vercel: serverless functions time out after about 10 seconds. Keep heavy work in the offline scan that writes `public/reports.json`.
- Errors: invalid input returns a clear 4xx message, never a raw 500.
- Claims: every number, quote, or fact in the UI or the video must have a source. If it is not verified, label it "unverified" or remove it.
- Claude Code quota: use Sonnet for routine sub-tasks, `/clear` between modules.
- AI disclosure: declare Claude Code and any other AI tools in the README and the submission form.

## 8. Attribution

- Commits written by an agent end with: `Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>` (or the model actually used).
- Pull request descriptions end with: `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

## 9. Team and agent split (suggested)

- Agent A — ICLAC parser and tests (no network).
- Agent B — Europe PMC scanner and Methods extraction.
- Agent C — Next.js UI, reads `public/reports.json` only.
- Agent D — evaluation: manual labelling of 50 preprints, precision and recall, limitations text.
- Coordinate through this file and small, reviewed commits. Do not edit another agent's module without saying so in the commit message.

## 10. Unverified facts (check before use)

- Count of 1 in 5 cell lines misidentified (cited as Weiskirchen, 2026): find the paper.
- L-02 counts (263 in 2022, 666 in March 2025), and 32,755 studies built on contaminated cells: find the source for each.
- VERIFIED, reproducible (Europe PMC full-text search, measured 2026-12-12, queries in `data/literature_counts.json`): open-access journal articles 2025-2026 mentioning SMMC-7721: 769, L-02: 347, HL-7702: 261, BT-20: 310; preprints: 0, 1, 0, 1. These are MENTIONS, not confirmed uses: always say so.
- 67 % of OpenAlex records incomplete: find the source.
- SMMC-7721 retraction, dated 6 Dec 2026: find the notice.
- Table sizes 560 and 48: CONFIRMED on the xlsx (2026-12-12).
- "More than 1,100 contaminated or misidentified lines" (mission statement): this is the count of the merged base (ICLAC Tables 1 and 2 plus Cellosaurus flags). Use the exact number printed by `scripts/build_cell_lines_db.py`, not a rounded claim, and say which sources it combines.
- "SMMC-7721 study retracted after 195 citations", and the name "The Ghosts of HeLa" for the 2017 coverage: find the notice and the article.
- The 2017 figure of 32,755 flawed studies and the L-02 numbers: same as above, find the source for each.
- ICLAC license (CC BY-NC-ND per the team): find the statement on iclac.org.
- Tool comparison (SciScore pricing, what each tool does): verify on each tool's own site before stating it.

## 11. Project layout and frontend

Status: the Python side exists (`scripts/`, `data/`, `tests/`). The frontend is planned, not created yet. Items marked (planned) do not exist until the Next.js setup is approved.

### 11.1 Folder map

```text
/                              repo root = Next.js project root (Vercel "Root Directory" = .)
├── app/                       (planned) Next.js App Router: pages and server routes
│   ├── layout.tsx             shell: header, kickoff banner "After the headlines", footer with sources
│   ├── page.tsx               "/" Observatory (Preprint Watch Ledger) + paper input + cards
│   ├── report/[id]/page.tsx   "/report/[id]" Evidence Card (static, built from reports.json)
│   ├── cell-line-check/page.tsx  pre-experiment cell check (Level 2). /cell-check redirects here
│   ├── data/cell-lines.json/  static route: slim index built at build time from data/cell_lines_db.json
│   ├── audit/page.tsx         paper and PDF auditor (Level 2)
│   ├── methodology/page.tsx   research and honesty section (Level 2)
│   ├── admin/                 /admin dashboard + /admin/login, Server Actions (login, dismiss)
│   └── api/                   server routes only: api/admin/contact/[id], api/admin/send
├── components/                (planned) UI only, no data access
│   ├── ui/                    primitives: Button, Badge, Card
│   ├── ledger/                severity badges, ledger list, filters
│   ├── evidence/              quote highlight, identity comparison, OpenAlex label
│   └── admin/                 admin dashboard, send dialog, login form
├── lib/                       (planned) logic and data access, no JSX
│   ├── schemas.ts             zod schemas: the contract with the Python output
│   ├── reports.ts             reads and validates public/reports.json
│   ├── cell-lines.ts          server only: validates cell_lines_db.json, joins reports + literature counts
│   ├── cell-search.ts         client-safe search (name, synonym, CVCL_, catalogue) and identity helper
│   ├── copy.ts                shared wording: tier labels, honesty labels, sources, author e-mail
│   ├── auth/                  admin session (signed cookie) and server-side checks (dal.ts)
│   ├── contacts/              contact extraction (Europe PMC XML), e-mail input, contact store
│   └── mail/                  Resend sender (test mode by default)
├── public/
│   ├── reports.json           generated by scripts/audit_preprints.py. Never edit by hand
├── scripts/                   offline Python jobs (Agent A and B). Never run on Vercel
├── data/
│   ├── cell_lines_db.json     generated, committed. Never edit by hand
│   └── raw/                   gitignored (methods cache, logs)
├── tests/                     Python tests (unittest)
├── docs/                      phase tracking (PHASE1_OBJECTIFS.md), mockups
├── .venv/                     gitignored
└── CLAUDE.md                  this brief
```

### 11.2 Frontend rules

- Stack (planned): Next.js (App Router, latest stable at setup time), TypeScript, Tailwind CSS, zod for validation. Vercel deploys from git, so gitignored raw files never reach the build.
- The frontend reads only the generated JSON in `public/`. It never reads `cellosaurus.obo.txt`, the ICLAC `.xlsx`, or Python code.
- Every JSON file carries a `schema_version`. `lib/schemas.ts` validates it on load. On a mismatch, show an explicit error state. Never crash, never show stale data as current.
- The home page shows the last scan date and the number of preprints scanned, read from `reports.json`. Never claim "real time" in the UI: the data is refreshed by an offline scan.
- Wording comes from `lib/copy.ts` only, so the honesty rules are applied in one place:
  - "bibliographic attention, not confirmed reuse" for OpenAlex counts;
  - "listed by Cellosaurus, absent from ICLAC v14" for tier 3 (never "new contamination" without a source);
  - "contradiction to verify" for `IMPOSSIBLE_STR_CLAIM` (never "impossible" alone).
- Severity is never shown by colour alone. Each tier has a text label and an icon (accessibility).
- Secrets (`ADMIN_PASSWORD`, `RESEND_API_KEY`) are read only in `app/api/` on the server. Never prefix them with `NEXT_PUBLIC_`. A password check in the browser is not a security check.
- Serverless functions time out after about 10 seconds. API routes never run a scan. They read `public/` or call a short external API.
- Invalid input returns a 4xx JSON message, never a raw 500.
- Every number, quote, or claim on screen links to its source (Europe PMC, Cellosaurus, ICLAC v14, OpenAlex). Unverified values are labelled "unverified" or removed.

### 11.3 Ownership and commits

- Agent C owns `app/`, `components/`, `lib/`, and the frontend config files. Agents A and B own `scripts/`, `data/`, `tests/`.
- Commit prefixes: `web:` for frontend, `scripts:` for Python, `data:` for generated files, `docs:` for CLAUDE.md and docs/.
- Changing another agent's module requires saying so in the commit message.

## 12. Frontend v1 decisions

Decided by the user on 2026-12-12. Override any earlier wording in this file for the UI.

- **UI language: English.** The French mockup in `docs/maquetteV1.png` is a layout reference only.
- **Remove** the "Vérifier plusieurs articles" button from v1.
- **PDF auditor (option b):** the browser extracts the text (for example with pdf.js). Only the Methods section is sent to a server function that runs the matching. The PDF file is never uploaded. Unverified: that the Python function on Vercel fits the 10-second limit. Test before relying on it.
- **Admin:** no modal on the home page. Two buttons at the top right of the header: "Log in to admin dashboard" (goes to `/admin`) and "View demo". The password is checked on the server only.
- **Ledger section** under the hero: three rows, then a button "View full dashboard" that opens `/dashboard`.
  - `/dashboard` lists every detected study: sort, search (is a given study in the list?), more detail, link to its report.
  - Default (not yet confirmed by the user): read-only and public. It shows no author e-mails.
- **Section title:** "Dernier article détecté et contacté" is kept, as the user asked. The word "contacté" is shown only for a study where an e-mail was actually sent after human review. Otherwise the status is "détecté".
- **Name:** "CellLedger", provisional.
- **Top banner removed** (user, 2026-12-12). This overrides the "top banner" of section 5. The first screen shows only the header, the wordmark, the check bar and the dotted wave. The key phrase "After the headlines" is shown above the "Latest detected and contacted preprints" section.
- **Check bar:** the left icon uploads a PDF (button or drag and drop). Until the PDF audit endpoint exists, the UI says so and the file never leaves the browser.

### 12.1 Admin e-mail (built 2026-12-12)

- `/admin/login`: password checked on the server (`ADMIN_PASSWORD`, constant-time), signed httpOnly cookie (`SESSION_SECRET`), 8 failed attempts per IP and per 15 min. `proxy.ts` only redirects; every admin page, action and route checks the session itself (`lib/auth/dal.ts`).
- `/admin`: the flagged studies from `reports.json`, in three tabs: To contact, Contacted, Dismissed. Filters: search and severity. Per study: View report, Send e-mail, Dismiss (with a reason, reversible).
- Contact: on demand, from the Europe PMC XML (front matter + "Contributor Information" block), never from the article text. The reviewer chooses a candidate or types an address. Addresses live only in the private store, never in `public/` or the repo.
- E-mail: fixed template `authorNotificationEmail` in `lib/copy.ts` (version stored with each send). The server rebuilds the text and refuses the send if its SHA-256 differs from the previewed text. A mandatory checkbox confirms the human review. One study per send.
- Store: Upstash Redis (`KV_REST_API_*`); local fallback `data/raw/admin_contacts.local.json`. A real send is recorded as `sent` and is final; a second send is refused (store lock + Resend `Idempotency-Key`).
- Test mode by default: without `MAIL_LIVE=1`, everything goes to `delivered@resend.dev` and the study stays "To contact". The public "Contacted" status (home page, revalidated every 5 min and after each send) appears only after a real send.
- Exception to the "about 10 s" rule: `api/admin/contact/[id]` sets `maxDuration = 60`. Europe PMC full text took 10 to 40 s per paper when measured on 2026-12-12. It reads one XML file, never runs a scan, and caches the result for 30 days. Check the real limit of the Vercel project after deploying (`vercel inspect <url> --json`).

Open points (not decided yet):

- Tier 3 label. Proposed: "Listed by Cellosaurus, absent from ICLAC v14" instead of "Early warning". Waiting for the user's answer.
- Whether `/dashboard` is public or behind the admin login.
