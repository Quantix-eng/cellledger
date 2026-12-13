# CellLedger — agent brief

Written for: AI coding agents working in this repo (Claude Code, parallel sub-agents). Read this whole file before you change anything.

## 1. What we are building

CellLedger is an open web tool that watches recent open-access biomedical literature (journal articles and bioRxiv/medRxiv preprints, 2025-2026, via Europe PMC) for use of misidentified or cross-contaminated cell lines, using the official ICLAC v14 register. It also audits a single paper on demand (DOI, PMID, or uploaded PDF) and gives lab staff a pre-order check on a cell line.
Subtitle: "Open-Access Literature Integrity Auditor (Journals & Preprints)" (user decision 2026-12-13, second revision: the ledger is mostly journal articles; `SUBTITLE` in `lib/copy.ts`; earlier "Open-Access Literature & Preprint Integrity Auditor" replaces "Open-Access Biomedical Literature & Cell-Line Integrity Watch", team decision 2026-12-12 after Incident 1: Europe PMC has full text for only about 7% of preprints, and the problematic lines appear mostly in journals (see `docs/INCIDENT_01_FAUX_POSITIFS.md`).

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
- Other tools to compare against (research section only): ICLAC, Cellosaurus, SciScore (freemium, credit-based), Seek & Blastn (DNA sequences), PCL_detector (text, ICLAC v10), celltag (raw data), Cell Line Verifier.

## 4. Data

Decision of the team (2026-12-12). Two raw files, both kept OUT of the public repo (gitignored): `cellosaurus.obo.txt` (118 MB, v57.0) and `Cross-Contaminations_v14_distribution.xlsx` (the ICLAC register; it replaces the `iclac_v14.csv` of the first brief).

- Main base: Cellosaurus OBO, license CC BY 4.0 (stated in the file header). A derived extract may be redistributed with attribution and a "changes made" note.
- ICLAC v14 xlsx: read in memory only to classify. License reported by the team as CC BY-NC-ND: unverified, the file itself carries no license text. Never commit the raw file. Parse the sheets by their headers: 560 rows (Table 1), 48 (Table 2), 1 (Table 3), checked by the build script.
- Committed deliverable: `data/cell_lines_db.json` (`meta.schema_version` 2), built by `scripts/build_cell_lines_db.py`. Never edit it by hand.
- Not-flagged lines (user request 2026-12-12): `scripts/build_cellosaurus_index.py` turns the OBO into `public/cellosaurus/` (meta.json, k/ key shards, e/ entry shards; ~46 MB raw, ~8 MB in git). Every Cellosaurus v57.0 line not in `cell_lines_db.json`, with bank catalogue numbers, weaker "Problematic cell line" warnings (Misclassified, Probably contaminated...) and ICLAC Table 3 withdrawals. Bank links use the templates of `cellosaurus_xrefs.txt` v57.0. The OBO has no STR profiles: never claim a line is authenticated, only "not flagged".
- ICLAC fields carried (user decision 2026-12-12, "facts only"): table, registration ID, authentic stock, and `iclac_facts` (claimed/actual species and cell type, contaminating line + AC, reported by, reference PubMed IDs/DOIs). The free-text `Notes` column is NOT carried: the UI links to the register. Licence: CC BY-NC-ND 4.0 (iclac.org, confirmed by the user).
- Selection: Cellosaurus `Problematic cell line` with status exactly `Contaminated`, `Misidentified` or `Misidentified/contaminated`. Excluded: Partially/Probably/Possibly..., Misclassified, Retracted, anything else. Every ICLAC Table 1 and 2 line is kept even if Cellosaurus does not flag it. Table 3 is dropped entirely.
- Tiers: `CRITICAL_NO_STOCK` (ICLAC Table 1), `ACTIONABLE_REPLACEMENT` (ICLAC Table 2, show `Authentic Stock Location` only when it is a bank + catalogue number, never invent one), `CELLOSAURUS_CONTAMINATED` (flagged by Cellosaurus, absent from ICLAC v14 Table 1/2).
- Tier `NON_VERIFIABLE` (user decision 2026-12-13): identifiers that match no established cell line, from Oste DJ et al., Int J Cancer 2024, doi 10.1002/ijc.34995 (PMID 38751110, abstract checked). Curated input `data/non_verifiable_lines.json`, merged by the build script; accession `NV_<name>` (not a Cellosaurus AC: links go to the paper). Kept: BSG-803, HGC-7901, HGC-803, MGC-823. Not added: GSE-1 (user), BGC-803 and BSG-823 (Cellosaurus misspellings of MGC-803 / BGC-823, already matched as Table 1), TIE-3 (not among the 7 identifiers the paper found used as lines; Cellosaurus misspelling of TE-3). The build refuses a name that Cellosaurus or the database already knows. Engine severity `medium` (`tier_base`); no matching rule changed: tuning and held-out sets give identical results (2026-12-13).
- `CELLOSAURUS_CONTAMINATED` is NOT "ahead of ICLAC". Most entries are derived from a contaminated parent line (`via_parent_line`) and most carry no PubMed evidence in the Cellosaurus comment. Say "listed by Cellosaurus, not in ICLAC v14", never "new discovery", unless a source proves it.
- Join key: `CVCL_` accession. Normalise with NFKC (full-width underscore `CVCL＿ZV94`) and split cells holding several ACs (`CVCL_1637 / CVCL_X507`; `CVCL_X507` does not exist in the OBO).
- Detection engine: `scripts/detector.py` (v2, rules frozen in commit `9ff0f42`). Do not loosen a rule without re-running the tuning set AND telling the user: precision is a public claim.
  - Alias modes come from the database: `off` (numbers only, descriptive phrases, misspelling or much more cited homonym, curated `HEK`), `strict` (5 characters or fewer, or a common English word: exact case + strong evidence), `normal`.
  - Every accepted mention needs cell-line evidence: RRID, a source (ATCC, cell bank, purchased from), a cell noun right after, a list introduced by "cell lines", or a key-resources table row. Every rejected candidate gets a written reason, counted in `reports.json`.
  - Homonyms: alias shared with a line outside the database -> `HOMONYM_VERIFY_ID`; several database lines -> `MULTIPLE_DB_CANDIDATES`; an RRID settles both.
  - Tuning set (`data/raw/tuning_cache.jsonl`) is never used for statistics and never published in `reports.json` (user decision 2026-12-12). Held-out set: `data/raw/methods_cache.jsonl`.
  - Publication filter (`apply_human_review` in `scripts/audit_preprints.py`): a detection labelled `no` by a human in `data/validation_sample_50.csv` is not published; an `IMPOSSIBLE_STR_CLAIM` labelled `no` is removed from that finding. Logged in `meta.human_review`. Statistics use the engine output before this filter.
- Engine v3 (`scripts/detector_v3.py`, frozen in commit `1cafbc5`, NOT in production yet): fixes the measured v2 errors listed in `docs/ENGINE_V3.md` (abbreviation sentence splits, broad criticism words, lists, species window, derived names, LO2, data mentions, literature-search papers, STR negation). v2 stays the production engine until the blind labels of `data/validation_v3_sample.csv` (papers fetched after the freeze by `scripts/fetch_heldout_v3.py`) show, in `scripts/evaluate_v3.py`, v3 precision at least v2's and at least as many confirmed uses (switch rule, user decision 2026-12-13, option A). **Final decision 2026-12-13 (user): v2 stays in production for the contest, no switch; v3 is documented only** (the switch rule is formally met, 49/53 vs 48/52, a difference of one paper, so it is not claimed as an improvement). `scripts/eval_engine.py` compares both engines on cached papers and checks the human labels; the tuning set and the v2 held-out set are design data for v3, never a v3 measurement. Engine selector: `CELLLEDGER_ENGINE` (`2` default, `3` = v3) in `scripts/audit_preprints.py`, used by the scan, the on-demand audit and the citing-papers lookup; steps in `docs/ENGINE_V3.md` section 6.
  - New v3 flags: `ACKNOWLEDGED_BY_AUTHORS` (the paper names the problem and still uses the line: shown as a use, user decision 2026-12-13); `DATA_ONLY_MENTION` and `STUDIED_NOT_USED` (severity `info`, also `FALSE_POSITIVE_AVOIDED`, never counted). Wording in `FLAG` / `notCountedReason` (`lib/copy.ts`).
  - Papers without a Methods heading (decision 2026-12-13, delegated by the user): text outside Methods is still never scanned. 38 of the 40 such v2 held-out papers were reviews, editorials or notices; the v3 path only adds the headings "Experimental" and "Protocol" (`extract_methods(extended=True)`).
- Only scan the Methods section: XML `<sec>` elements with `sec-type` or title matching `method`, `experimental`, `materials`. Not the abstract, not the discussion. A sentence that criticises the line (misidentified, ICLAC, avoid, not used...) is `FALSE_POSITIVE_AVOIDED`, severity `info`.
- `IMPOSSIBLE_STR_CLAIM`: Table 1 line + a positive STR/authentication claim in Methods (not negated). `scope: local` (within 2 sentences) gives `critical` in the engine output, `paper_wide` gives `high`. The UI shows both as `high` (`displaySeverity` in `lib/schemas.ts`, user decision 2026-12-13): a Table 1 line can be studied under its real identity (e.g. SK-N-MC as Ewing sarcoma), and the human-labelled precision of this flag is 1 of 2. The frozen engine and `reports.json` are unchanged. It is a contradiction candidate for a human, not proof: a paper may have used STR to find the contamination.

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
- Never commit `.env`, keys, tokens, or private notes. Pre-kickoff brainstorming notes live outside the repo and are declared in `README.md` ("Prior Work & Pre-Kickoff Preparation"); do not copy from them into the repo without asking.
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

## 10. Facts and their sources (check before use)

Status words: VERIFIED = measured by us, reproducible from the repo. SOURCE GIVEN = reference supplied by the user on 2026-12-12 (`human-request.md` B1); the figure inside the paper has not been re-read by an agent, so quote the paper, not a rounded number. REMOVE = must not appear in the UI or the video.

- VERIFIED (Europe PMC full-text search, measured 2026-12-12, queries in `data/literature_counts.json`): open-access journal articles 2025-2026 mentioning SMMC-7721: 769, L-02: 347, HL-7702: 261, BT-20: 310; preprints: 0, 1, 0, 1. These are MENTIONS, not confirmed uses: always say so.
- VERIFIED (human labels, `data/validation_metrics.json`, `scripts/evaluate_validation.py`): precision 35/38 detections (92%, Wilson 95% 79-97%), 7.9 false positives per 100; general sample 21/24; papers using an ICLAC Table 1 line in the general sample 8/256 (about 1 in 32). Always give the interval and the caveats (one labeller, not blind; recall not measured).
- VERIFIED: table sizes 560 (Table 1) and 48 (Table 2) on the xlsx. Merged base: 1,182 cell lines (559 Table 1, 48 Table 2, 575 Cellosaurus only) + 4 non-verifiable identifiers = 1,186 entries (2026-12-13), printed by `scripts/build_cell_lines_db.py`. Say which sources it combines; never "more than 1,100" without them.
- SOURCE GIVEN: 1 in 5 cell lines misidentified, Weiskirchen 2026, MedSci, DOI 10.3390/medsci14010025.
- SOURCE GIVEN: L-02 papers, 263 (2022) and 666 (March 2025), DOI 10.1186/s41073-025-00170-2 (Research Integrity and Peer Review 2025, "Misidentified cell lines: failures of peer review..."). The same paper is in our validation sample as a correctly labelled false positive (it studies the lines, it does not use them).
- SOURCE GIVEN: 32,755 studies built on contaminated cells, Horbach & Halffman 2017, PLOS ONE, DOI 10.1371/journal.pone.0186281.
- SOURCE GIVEN: SMMC-7721 retraction. The official Nature Communications notice is dated 19 Aug 2026; 6 Dec 2026 is the date of a news article in The Scientist. Never write "retracted 6 Dec 2026". The exact notice URL and the "195 citations" figure are still to be found.
- SOURCE GIVEN: ICLAC licence CC BY-NC-ND 4.0 (statement on iclac.org/databases/cross-contaminations/). Attribution text decided by the user, in `README.md` and the site footer (`DATA_ATTRIBUTION` in `lib/copy.ts`).
- SOURCE GIVEN, tool comparison: SciScore is freemium / credit-based, usable before or at submission (sciscore.com); Seek & Blastn targets nucleotide sequences and lists contaminated lines in the text; celltag works on raw FASTQ/BAM files, not on manuscripts (bioRxiv DOI 10.64898/2026.11.27.769708); Cell Line Verifier checks the lines of a PDF against Cellosaurus (cell-line-verifier.com). Do not write "SciScore is paid after submission".
- REMOVE: "67 % of OpenAlex records incomplete" (misattributed: 67 % was an old rate of linked references in OpenAlex, now 84 %).
- VERIFIED: "The ghosts of HeLa" is the title of Horbach & Halffman 2017 (PLoS ONE, DOI 10.1371/journal.pone.0186281). Abstract: "32,755 articles reporting on research with misidentified cells, in turn cited by an estimated half a million other papers."
- VERIFIED (abstracts read 2026-12-13): PCL_detector, RRID:SCR_027703 (Université Grenoble Alpes GitLab; registry record: SciSpacy NER, Cellosaurus dump Feb 2021, ICLAC v10, no validation data listed); compared among 11 tools in Eckmann P et al. 2025, arXiv:2507.17991. Babic Z et al., eLife 2019;8:e41676: Methods of about 2 million PMC papers, 8.6% of unique cell-line NAMES on the problematic list, 3.3% in the 634 papers with RRIDs. Unit = name, not paper: never compare it with our per-paper rates. Seek & Blastn = Labbé C et al., PLoS ONE 2019, DOI 10.1371/journal.pone.0213266 (nucleotide sequence reagents). Shown in `/methodology` ("Prior work and other tools", `PRIOR_WORK` in `lib/copy.ts`).
- PENDING: census (`scripts/census.py`, `public/census.json`): every database line searched in NCBI PMC open access 2025-2026, engine v2 unchanged. An absolute count (lower bound), never a rate. Its precision comes only from the human labels of `data/census_sample_30.csv`.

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
│   ├── cell-search.ts         client-safe search (name, synonym, CVCL_, catalogue), identity helper, CleanStore
│   ├── copy.ts                shared wording: tier labels, honesty labels, sources, author e-mail
│   ├── auth/                  admin session (signed cookie) and server-side checks (dal.ts)
│   ├── contacts/              contact extraction (Europe PMC XML), e-mail input, contact store
│   └── mail/                  Resend sender (test mode by default)
├── public/
│   ├── reports.json           generated by scripts/audit_preprints.py. Never edit by hand
│   ├── descendants.json       generated by scripts/citation_descendants.py: papers citing each report (OpenAlex) and
│   │                          whether their Methods name the same line (Europe PMC). Human labels: data/descendants_review.csv
│   ├── literature_trend.json  generated by scripts/literature_trend.py: yearly Europe PMC mentions per 100,000 records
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
  - "Flagged by Cellosaurus v57.0 (not in ICLAC v14 Register)" for tier 3 (never "new contamination" without a source; confirmed by the user 2026-12-12);
  - "Contradiction to verify: ICLAC Table 1 line (no authentic stock) + STR authentication claimed" for `IMPOSSIBLE_STR_CLAIM` (never "impossible" alone; confirmed by the user 2026-12-12).
- Type scale (user decision 2026-12-13, raised twice): no text below 14px, SVG included (`text-xs` = 14px for short labels only, `text-sm` = 16px for notes and sentences, body 17px, `/methodology` 18px; set in `app/globals.css`). Traceability notes (source, version, date, query) go in `components/ui/SourcesNote.tsx` ("Sources & method"); caveats that qualify a number on screen (mentions vs uses, OpenAlex attention, STR) stay visible.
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
- **Admin:** no modal on the home page. One button at the top right of the header: "Log in" (goes to `/admin`). "View demo" lives on `/admin/login` only (user, 2026-12-13, see 12.3). The password is checked on the server only.
- **Ledger section** under the hero: three rows, then a button "View full dashboard" that opens `/dashboard`.
  - `/dashboard` lists every detected study: sort, search (is a given study in the list?), more detail, link to its report.
  - Default (not yet confirmed by the user): read-only and public. It shows no author e-mails.
- **Section title:** "Dernier article détecté et contacté" is kept, as the user asked. The word "contacté" is shown only for a study where an e-mail was actually sent after human review. Otherwise the status is "détecté".
- **Name:** "CellLedger", provisional.
- **Top banner removed** (user, 2026-12-12). This overrides the "top banner" of section 5. The first screen shows only the header, the wordmark, the check bar and the dotted wave. The key phrase "After the headlines" is shown above the "Latest detected and contacted preprints" section.
- **Check bar:** the left icon uploads a PDF (button or drag and drop). Until the PDF audit endpoint exists, the UI says so and the file never leaves the browser.

### 12.1 Admin e-mail (built 2026-12-12, sending disabled 2026-12-13)

- **User decision 2026-12-13: the site never sends e-mail.** `SENDING_DISABLED = true` in `lib/mail/policy.ts` overrides every env variable (`mailConfig` returns disabled; `POST /api/admin/send` answers 410). The dialog only copies the draft (To, Subject, text) after the review checkbox, next to `DRAFT_WARNING` (measured false-positive rate). The report page button is "Copy polite reviewer/author draft", with the same warning. The rest of this section describes the dormant send path.

- `/admin/login`: password checked on the server (`ADMIN_PASSWORD`, constant-time), signed httpOnly cookie (`SESSION_SECRET`), 8 failed attempts per IP and per 15 min. `proxy.ts` only redirects; every admin page, action and route checks the session itself (`lib/auth/dal.ts`).
- `/admin`: the flagged studies from `reports.json`, in three tabs: To contact, Contacted, Dismissed. Filters: search and severity. Per study: View report, Send e-mail, Dismiss (with a reason, reversible).
- Contact: on demand, from the Europe PMC XML (front matter + "Contributor Information" block), never from the article text. The reviewer chooses a candidate or types an address. Addresses live only in the private store, never in `public/` or the repo.
- E-mail: fixed template `authorNotificationEmail` in `lib/copy.ts` (version stored with each send). The server rebuilds the text and refuses the send if its SHA-256 differs from the previewed text. A mandatory checkbox confirms the human review. One study per send.
- Store: Upstash Redis (`KV_REST_API_*`); local fallback `data/raw/admin_contacts.local.json`. A real send is recorded as `sent` and is final; a second send is refused (store lock + Resend `Idempotency-Key`).
- Sending is OFF by default. `MAIL_ENABLED=1` is required to send at all (`lib/mail/policy.ts`). Until a sender domain is verified in Resend, it must stay unset: no e-mail, not even a test one, leaves the site. Without `MAIL_LIVE=1`, enabled sends go to `delivered@resend.dev` and the study stays "To contact". The public "Contacted" status (home page, revalidated every 5 min and after each send) appears only after a real send.
- Exception to the "about 10 s" rule: `api/admin/contact/[id]` sets `maxDuration = 60`. Europe PMC full text took 10 to 40 s per paper when measured on 2026-12-12. It reads one XML file, never runs a scan, and caches the result for 30 days. Check the real limit of the Vercel project after deploying (`vercel inspect <url> --json`).

### 12.2 On-demand audit (built 2026-12-12)

Decided by the user on 2026-12-12 (4 questions). The check bar on `/` now works end to end.

- **Engine:** the Python detector v2, unchanged. `scripts/engine_api.py` (`run(payload)`) is the single entry point; `api/engine.py` is the Vercel Python function (secret header `ENGINE_SECRET`, not public); locally `lib/audits/engine.ts` runs the same file in a child process. No TypeScript port.
- **Route:** `POST /api/audit` (`app/api/audit/route.ts`), body `{input}` (link, DOI, PMID, PMCID, PPR id) or `{pdf: {title, blocks}}`. Same-site only, JSON only, 1 MB cap, 4xx JSON for every bad input. Links are never fetched: only the identifier written in them is read (`lib/parse-input.ts`, re-run on the server). Since 2026-12-13 (user decision) any http(s) link that contains a DOI is accepted (publisher pages), plus Europe PMC / PubMed / PMC links and `nature.com/articles/<id>`; a link without a DOI gets "copy the DOI". Local and IP addresses are refused.
- **Errors:** every error body is `{error, code, retryable, paper_url?}`. Codes: `invalid_input`, `not_found`, `not_indexed` (preprint not in Europe PMC yet), `no_open_fulltext`, `no_methods`, `upstream_slow`, `upstream_error`, `quota`, `busy`, `engine_unavailable`, `store_unavailable`. The check bar picks its action from `code` (upload PDF, open the paper, try again), never from the wording. Never tell the visitor to "try again" for a failure that cannot change.
- **Known failures:** `no_open_fulltext` and `no_methods` are remembered 24 h, `not_found` and `not_indexed` 6 h (`lib/audits/store.ts`), answered at once and without quota. Source errors are never remembered.
- **Flow:** known paper (scan or earlier check) -> open it, no quota. Else quota (10 new analyses per hour per visitor, 300 per day for the site, `lib/audits/store.ts`) -> one analysis per paper at a time (lock) -> engine -> report validated with zod -> stored.
- **Storage:** same store as the admin contacts (Upstash Redis; local file `data/raw/cellledger_audits.local.json` in dev). Redis is required on Vercel: without it `/api/audit` answers 503 (quotas cannot be kept). `public/reports.json` is never written.
- **Publication:** a DOI/PMID/link report is added to the public ledger (home, `/dashboard`) with the badge "On request, not human-reviewed" (`origin: "on_demand"`). Statistics and `meta.honesty` still describe the offline scan only. A PDF report is private (`origin: "on_demand_pdf"`): random id `pdf_...`, never listed, `noindex`, deleted after 30 days, because its text cannot be checked against the paper. Only the Methods text leaves the browser.
- **Preprints (user decision 2026-12-13, D + A + C + B):** for a bioRxiv/medRxiv DOI (10.1101 or 10.64898) not in PMC: bioRxiv API (`api.biorxiv.org/details/{biorxiv|medrxiv}/{doi}`) -> (C) published version in PMC, analysed and labelled "Published version analyzed (via PMC)" (`analysed_version: "published"`, `preprint_doi`) -> (A) the versioned PDF `{site}/content/{doi}v{n}.full.pdf`, ONE plain GET with the identified User-Agent, no cookies, no browser emulation, stop at the first refusal (no retry), read in memory with pypdf and never stored; report public with "Source: bioRxiv PDF (auto-extracted)" and the note that the 92 % precision was measured on XML -> Europe PMC XML if it has one -> (B) `pdf_unavailable` with the direct PDF link: the visitor downloads it and drops it on the check bar. XML/HTML pages of bioRxiv stay forbidden (bot challenge). Measured 2026-12-13: 1.3-4 s per preprint.
- **PDF Methods detection** (`methods_from_text` in Python, `methodsFromText` in `lib/pdf-methods.ts`, same cases in `tests/fixtures/pdf_methods_cases.json`): margin line numbers are removed when the text is line-numbered (only numbers that follow the numbering, so "HEK293" or "CO2" stay); wider heading list ("Materials and Protocols", "Material and methods"...). Detector rules unchanged: tuning set and held-out set give identical results (2026-12-13).
- **Full text (`scripts/paper_fetch.py`, on-demand only):** DOI/PMID -> NCBI PMC ID converter (0.3-0.5 s) -> NCBI efetch JATS XML (about 0.6 s); metadata from the JATS front matter. Europe PMC only when PMC has no open body (preprints, papers outside PMC), and its `fullTextXML` is requested only when the search record says `inEPMC = Y` and `isOpenAccess = Y`. Measured 2026-12-13: journal papers in PMC 1.2-2.6 s end to end; preprint without text refused in about 1-15 s (was 24-54 s then a false "try again"); preprint with text 15-40 s (Europe PMC `fullTextXML` alone 14-31 s). A missing Methods section in PMC XML is final (no Europe PMC retry: same XML). The offline scan is unchanged (Europe PMC only). Cite NCBI PMC where sources are listed.
- **Time budget:** `api/engine.py` and the route have `maxDuration` 60 (`vercel.json`); the engine stops starting requests after 54 s.
- **Not done:** `/admin` still lists only scan studies (open question D2 in `human-request.md`). The Python function next to Next.js on Vercel is untested until the first deployment (D1).

### 12.4 Papers citing a report (built 2026-12-13)

- Offline: `scripts/citation_descendants.py` -> `public/descendants.json` for every report of the scan (OpenAlex `cites:`, Methods from Europe PMC, frozen engine v2). Human labels in `data/descendants_review.csv` (`human-request.md` B3): only confirmed links are highlighted.
- On request (user decision 2026-12-13): a report added from the check bar is not in that file. The report page then calls `POST /api/citing/[id]` after it has loaded (`components/evidence/CitingLoader.tsx`). Route -> `lib/audits/citing.ts` -> engine `{"kind": "citing"}` -> `scripts/citing_api.py`: the 200 most recent citing works, Methods of at most 25 with a PMCID read from NCBI PMC (3 workers: NCBI allows 3 requests per second without a key), 48 s budget. Same grouping code as offline (`make_child`). Measured 2026-12-13: 32 citing papers, 20 read, 12.6 s (engine) / 17.4 s (route); cached answer 0.3 s.
- Guards: same-site POST, report must exist with a counted finding and an OpenAlex id, private PDF reports refused, lock per report, 200 computations per day for the site, answer cached 7 days. Separate from `/api/audit`: it can never slow down or break an audit. `maxDuration` 60 (`vercel.json`).
- Nothing on request is human-reviewed: every "same line" link there shows "Human review pending".

### 12.3 Admin sandbox (built 2026-12-13)

Asked by the user on 2026-12-13: "View demo" moved from the header to `/admin/login`, and it opens the post-login dashboard in an isolated sandbox.

- **Route:** `/admin/sandbox` (static page). `proxy.ts` lets it through without a session. It never calls `requireAdmin`, never reads the contact store (no real status, no address) and shows the same flagged studies as `/admin` (public scan only).
- **Simulation:** `AdminDashboard` takes a `sandbox` kit (e-mail inputs built on the server with `toEmailReport`). Dismiss, restore, "Look up all contacts" and send run in the tab's memory only: no Server Action, no `/api/admin/*` call, no Resend call. The recipient is an `example.org` address (reserved domain). A reload resets the sandbox; "View report" opens a new tab to keep it.
- **Marker:** animated gradient ring around the window plus a pinned banner ("Sandbox", Log in, Exit sandbox), `components/admin/SandboxFrame.tsx`. Wording in `SANDBOX` (`lib/copy.ts`).

### 12.5 Public API, editors page, weekly scan (built 2026-12-13)

- **API:** `GET /api/v1/check?doi|pmid|pmcid|input=...` (paper) or `?cell=...` (name, synonym, CVCL accession, catalogue number). `app/api/v1/check/route.ts`; JSON contract in `lib/api-v1.ts` (tested). Same service, quotas and ledger rules as the check bar (`auditFromInput`); CORS open, GET only. Every answer carries `origin.human_reviewed`, measured precision, caveats and sources.
- **`/editors`:** "Try it" (runs the request, shows the JSON, copies the curl), endpoint reference, limits, honesty box, downloads `/reports.json` and `/data/cell_lines_db.json` (static route) with attribution and "changes made".
- **Weekly scan:** `.github/workflows/ci.yml` job `weekly-scan` (Mondays 06:17 UTC + manual) runs `scripts/weekly_update.py`: papers of the last 8 days, frozen engine v2, flagged ones appended with `selection: "weekly:<date>"`, logged in `meta.weekly_updates`. Never changes `meta.scan`, `meta.honesty`, `meta.concept_stats`; excludes ledger papers, human-labelled false positives and `data/tuning_ids.json`. Commits `public/reports.json`; redeploys only if the repo variable `WEEKLY_DEPLOY` is `true` with `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` secrets.
- **ICLAC:** README states that permission was requested from `info@iclac.org` on 2026-12-13 (user statement); update it when ICLAC answers.

Decided 2026-12-13 (user): `/dashboard` stays public and read-only; e-mails stay disabled for the contest; on-demand reports stay out of `/admin`; production is deployed by CLI from a clean HEAD export (not git-connected).
