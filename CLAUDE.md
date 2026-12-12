# CellLedger — agent brief

Written for: AI coding agents working in this repo (Claude Code, parallel sub-agents). Read this whole file before you change anything.

## 1. What we are building

CellLedger is an open web tool that watches new biomedical preprints (bioRxiv, medRxiv) for use of misidentified or cross-contaminated cell lines, using the official ICLAC v14 register. It also audits a single paper on demand (DOI, PMID, or uploaded PDF) and gives lab staff a pre-order check on a cell line.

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
- OpenAlex `cited_by_count` measures citation attention only. It does NOT prove reuse of the cells. Always label it "citation attention, not confirmed reuse".
- Other tools to compare against (research section only): ICLAC, Cellosaurus, SciScore (paid after submission), Seek & Blastn (DNA sequences), celltag (raw data), Cell Line Verifier.

## 4. Data

- Source file: `data/iclac_v14.csv`. NOT YET IN REPO. Do not invent its content. If it is missing, stop and ask.
- Parse the three tables by their headers, not by row position. Record the row count per table and check it against the expected counts: 560 (Table 1), 48 (Table 2). These counts come from the team's notes; confirm them on the real file.
- Name matching:
  - Use the main name plus synonyms in parentheses. Example: `2008/C13*5.25 (C13, OV2008/C13)` gives aliases `C13` and `OV2008/C13`.
  - Strip the `[Multiple cell lines with same name, see Cellosaurus]` tag and mark the entry `HOMONYM_VERIFY_ID`. Show "Verify Cellosaurus AC" in the UI.
  - For short names (fewer than 4 characters, e.g. `KB`, `WISH`): case-sensitive, whole-word match, plus a nearby cell-culture word (`cells`, `cell line`, `ATCC`, `cultured`).
- Only scan the Methods section: XML `<sec>` elements with `sec-type` or title matching `method`, `experimental`, `materials`. Not the abstract, not the discussion. Papers that criticise a contaminated line must not be flagged as using it.

## 5. Architecture

- Backend (Python 3): `scripts/audit_preprints.py`.
  - Europe PMC REST: `SRC:PPR AND OPEN_ACCESS:Y AND HAS_FT:Y`, preprints from 2025–2026.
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

6. Evidence Card at `/report/[id]`.
7. OpenAlex exposure count with the honest label.
8. Paper & PDF auditor (DOI, PMID, or upload).
9. Research and honesty section, with our measured precision and recall on 50 preprints.

Level 3 — only if ahead of schedule:

10. Pre-experiment cell check with the stock link (ATCC, DSMZ, ECACC, JCRB, RIKEN catalogue numbers).
11. Polite author draft and admin send via Resend.

Level 4 — video "next steps" only, do not build: browser extension, antibody and DNA-sequence checks, open editorial webhook.

Priority rule from the team: a working workflow beats a big idea that does not work.

## 7. Working rules for agents

- Never print full CSV or JSON files to the terminal. Inspect at most 5 lines.
- Never load a data file into your context (no full Read of a dataset, CSV, JSON, OBO, XLSX). Look only at the lines you need, or a small sample (`head`, `grep -m`, `awk`, a short script that prints aggregates). Large files (e.g. `cellosaurus.obo.txt`, 118 MB) are processed by scripts, never read by you.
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
- 67 % of OpenAlex records incomplete: find the source.
- SMMC-7721 retraction, dated 6 Dec 2026: find the notice.
- Table sizes 560 and 48: confirm on `data/iclac_v14.csv`.
- Tool comparison (SciScore pricing, what each tool does): verify on each tool's own site before stating it.
