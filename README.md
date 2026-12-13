<div align="center">

<img src="public/brand/cellledger-logo.png" alt="CellLedger logo" width="120" height="120">

# CellLedger

**Open-Access Literature Integrity Auditor (Journals & Preprints)**

*BlindSpot Hackathon 2026 · Theme: Neglected · Zone: Research Infrastructure · Kickoff phrase: "After the headlines"*

### [🔬 Open the live site: cellledger.vercel.app](https://cellledger.vercel.app)

[Ledger](https://cellledger.vercel.app/dashboard) · [Check a cell line](https://cellledger.vercel.app/cell-line-check) · [Public API](https://cellledger.vercel.app/editors) · [Method and limits](https://cellledger.vercel.app/methodology)

### [▶️ Demo video](https://www.youtube.com/watch?v=ijHRNgNFEzA)

Backup copy of the same video in this repository: [`docs/video/cellledger-demo.mp4`](docs/video/cellledger-demo.mp4) (1:57, 51 MB)

No sign-in needed. Try it: [SMMC-7721 in the API](https://cellledger.vercel.app/api/v1/check?cell=SMMC-7721)

</div>

---

Misidentified and cross-contaminated cell lines made headlines around 2017, and then the story left the news. The problem did not go away. CellLedger checks recent open-access papers (journal articles and bioRxiv/medRxiv preprints, 2025-2026, via Europe PMC) for cell lines listed in the ICLAC register v14 or flagged by Cellosaurus. It reads only the Methods section, quotes the exact sentence it matched, and tells a lab whether an authentic stock of the line exists.

## 1. Why does this matter?

Cell lines are the raw material of a large share of biomedical research. When a line is not what its label says, every result built on it describes the wrong tissue, and the error spreads through citations.

- **Scale.** Horbach and Halffman counted **32,755 articles** reporting research on misidentified cells, *"in turn cited by an estimated half a million other papers"* (PLoS ONE 2017, doi 10.1371/journal.pone.0186281).
- **It did not stop after the headlines.** The problem made news around 2017, then left it. Papers naming the HeLa-derived "liver" line L-02 grew from 263 (2022) to 666 (March 2025) (Research Integrity and Peer Review 2025, doi 10.1186/s41073-025-00170-2). Our own Europe PMC count: SMMC-7721, sold as liver cancer but actually HeLa, was still named in 29.2 of every 100,000 records in 2025 (542 records; mentions, not confirmed uses; `public/literature_trend.json`).
- **The error is already spreading.** Of the 67 papers in our ledger (2025-2026), 33 are already cited, by 157 papers. We read the Methods of the 57 citing papers with open full text: **9 of them use the same problematic line again**, all 9 confirmed by a human reading the paper (`data/descendants_review.csv`, `public/descendants.json`). A citation alone is not proof that cells were shared; these 9 name the line in their own Methods.
- **Measured by us, today.** In our human-labelled general sample of recent open-access papers, **8 of 256** papers with a readable Methods section used a line from ICLAC Table 1, for which no authentic stock exists anywhere (about 1 in 32; 95% interval 1.6% to 6.0%; one labeller, `data/validation_metrics.json`).

**If CellLedger worked perfectly and were widely used:** an editor or reviewer would see, at submission, that a manuscript's Methods name a line with no authentic stock; a lab would learn, before ordering, that a line is misidentified and where an authenticated stock exists (ICLAC Table 2) or which line to use instead. Each catch stops one more paper, and the papers that would build on it, from describing the wrong cells.

## 2. Who else is working on it?

**What we looked for:** free tools that check *published papers* against the ICLAC register, say whether an authentic stock exists, and keep watching new literature. We searched tool registries (RRID), the literature (Europe PMC, PubMed, arXiv) and the web, also with AI research tools such as Perplexity, and read each tool's own description or abstract.

| Tool | What it does | What is missing for this problem |
|---|---|---|
| ICLAC register v14 | The reference list of misidentified lines (Table 1: no authentic stock; Table 2: stock exists) | A list, not a checker: nobody is told when a new paper uses a listed line |
| Cellosaurus | Cell-line knowledge base, flags problematic lines | Same: a lookup per line, no scan of papers |
| SciScore | Rigor score of one manuscript, including how resources such as cell lines are identified | Freemium and credit-based, one manuscript at a time, no public ledger of the published literature |
| Cell Line Verifier | Checks the cell lines of one PDF against Cellosaurus | One PDF at a time; no watch of new papers |
| PCL_detector (RRID:SCR_027703) | Named-entity detection of problematic lines in text | Registry record cites a Cellosaurus dump of Feb 2021 and ICLAC v10; no validation data listed |
| Seek & Blastn (Labbé et al. 2019) | Checks nucleotide sequence reagents in papers | Targets DNA sequences, not cell-line identity |
| celltag | Cell-line identity from raw sequencing files (FASTQ, BAM) | Works on data deposits, not on manuscripts |

**What we found missing:** no free, public tool combines the ICLAC v14 register, the Table 1 / Table 2 split (is there an authentic stock?), a check of STR authentication claims, a continuous ledger of recent open-access papers, and a published, human-measured precision. Babic et al. (eLife 2019) measured the problem once at scale on PMC Methods sections (per unique cell-line name, not per paper, so not comparable with our rates). Sources and abstracts: `/methodology`, "Prior work and other tools".

## 3. Why is 24 hours enough?

Because the core is small: a reference list (ICLAC v14 + Cellosaurus), a rule-based matcher that reads only the Methods section and quotes the exact sentence, and a page that shows the result. All of it works today on the live site: audit a paper by DOI, PMID, link or PDF, or check a cell line before ordering. Everything else on the site is a convenience built around that core.

**Next step, named:** measure recall properly on a larger blind sample, then decide between engine v3 and a language-model second pass on the candidate sentences (see "Built, not shipped / Next steps").

## Prior Work & Pre-Kickoff Preparation

No line of code and no mockup was written before the kickoff (12 December 2026, 18:00 GMT). Before the kickoff, the author kept only brainstorming notes in a local folder outside this repository; none of its content was copied into the repo. The repository was created after the kickoff (first commit 18:02 GMT) and its full history is public. Per the contest rules, only work done after the kickoff is scored, and nothing is hidden.

**Commit history.** A local loop committed and pushed the working tree every 15 minutes (`autosync` commits) so that no work could be lost and the history stays complete. The other commits are hand-written, with a prefix (`web:`, `scripts:`, `data:`, `docs:`).

## What was built during the hackathon

| Area | Delivered |
|---|---|
| Data | A merged cell-line base from Cellosaurus v57.0 and ICLAC v14 (1,182 lines: 559 Table 1, 48 Table 2, 575 Cellosaurus only) plus 4 non-verifiable identifiers; a separate index of every other Cellosaurus line for "not flagged" answers |
| Detection engine | Rule-based detector with a written reason for every rejected candidate; frozen before the held-out papers were fetched. Engine v3 built and evaluated, not shipped |
| Evidence | A blind human-labelled sample (48/52 detections confirmed) and a first 50-row sample, precision with Wilson intervals, a documented false-positive incident (`docs/INCIDENT_01_FAUX_POSITIFS.md`) |
| Ledger | 67 flagged papers in `public/reports.json`, each with the quoted Methods sentence, tier, STR contradiction candidates and citation exposure |
| On-demand audit | DOI, PMID, PMCID, link or PDF, through Europe PMC, NCBI PMC and bioRxiv/medRxiv, with quotas and cached failures |
| Tools for users | Pre-order cell-line check, evidence cards, public JSON API and open data |
| Operations | Weekly scan in GitHub Actions, CI (typecheck, 60 Node tests, 94 Python tests), CLI deployment from a clean export of `HEAD` |
| Honesty rules | Wording kept in one file (`lib/copy.ts`); author e-mail is draft-only (human-in-the-loop); every number carries a source or the label "unverified" |

## What you can do on the site

- **Ledger** (`/`, `/dashboard`): the papers flagged by the scan, with severity filters, search and a link to each report. Three one-click demo cases on the home page.
- **Evidence card** (`/report/<id>`): the exact Methods sentence with the cell line highlighted, claimed versus actual identity, Cellosaurus link, citation exposure (OpenAlex, bibliographic attention, not confirmed reuse) and a draft message to copy (nothing is sent).
- **Check a paper** (check bar on `/`): DOI, PMID, PMCID, link or PDF. A PDF is read in the browser and only its Methods text is sent.
- **Check a cell line before ordering** (`/cell-line-check`): search by name, synonym, `CVCL_` accession or bank catalogue number (ATCC, DSMZ, ECACC, JCRB, RIKEN). Shows the validity advice and the stock link (Table 2) or an alternative line (Table 1).
- **Public API and open data** (`/editors`), and the method and its limits (`/methodology`).
- **Reviewer dashboard** (`/admin`, password protected; `/admin/sandbox` is a public simulation with no real data). It prepares drafts only.

## What a detection means

| Label | Meaning |
|---|---|
| ICLAC Table 1: No authentic stock | No authentic stock of the line is known to exist |
| ICLAC Table 2: Authentic stock available | Some stocks are misidentified, but an authenticated stock exists |
| Flagged by Cellosaurus v57.0 (not in ICLAC v14 Register) | Cellosaurus flags the line, the ICLAC v14 register does not list it |
| Non-verifiable identifier (Oste et al. 2024) | A name used as a cell line in papers, but no established line of that name is known (BSG-803, HGC-7901, HGC-803, MGC-823; source: Int J Cancer 2024, doi 10.1002/ijc.34995) |
| Contradiction to verify: ICLAC Table 1 line (no authentic stock) + STR authentication claimed | Candidate for a human to review, not proof: STR may be how the authors found the problem |

A detection is a name match with cell-line evidence (RRID, cell bank, "cells" after the name...). It shows that the paper names the line as material. It does not prove that the stock the lab used was contaminated.

## Measured results (held-out papers, human-labelled)

**Headline: 48 of 52 detections were real uses (92%, 95% Wilson interval 82% to 97%)**, engine v2 (production) on papers fetched after the rules were frozen, labelled by one person blind to the engine's decisions but not to the line name (`data/validation_v3_sample.csv`, `scripts/evaluate_v3.py`, `data/validation_metrics_v3.json`). Recall is relative to the pairs in that sheet, not a true recall.

**First sample (not blind):**

The detection rules were frozen in commit `9ff0f42` before 350 new papers were downloaded (340 journal articles, 10 preprints). The author then labelled a sample of 50 detections and non-detections (`data/validation_sample_50.csv`). Computed by `scripts/evaluate_validation.py`, written to `data/validation_metrics.json`:

| Measure | Result | 95% interval (Wilson) |
|---|---|---|
| Precision, all detections in the sample | 35 / 38 (92%), 7.9 false positives per 100 | 79% to 97% |
| Precision, general sample only | 21 / 24 (88%) | 69% to 96% |
| Precision, papers found by searching a line name | 14 / 14 | biased towards those names |
| STR contradiction confirmed | 1 / 2 | too few cases |
| Papers using a flagged line, general sample | 21 / 256 papers with a readable Methods section (about 1 in 12) | 5.4% to 12.2% |
| Papers using an ICLAC Table 1 line, general sample | 8 / 256 (about 1 in 32) | 1.6% to 6.0% |

Limits of these numbers: a single labeller who saw the automatic output; some rows were judged from the matched sentence alone; recall is not measured (only 12 miss checks, with 1 miss found). The false positives and the first version of the engine (122 of 403 papers flagged, mostly wrongly) are documented in `docs/INCIDENT_01_FAUX_POSITIFS.md` (French).

## How it works

1. `scripts/build_cell_lines_db.py` merges the Cellosaurus OBO and the ICLAC v14 register into `data/cell_lines_db.json` (1,182 cell lines: 559 ICLAC Table 1, 48 ICLAC Table 2, 575 flagged by Cellosaurus only; plus 4 non-verifiable identifiers from Oste et al. 2024, `data/non_verifiable_lines.json`). The two raw files are not tracked in this repository (see "Sources and attribution" for one early mistake in the history).
2. `scripts/audit_preprints.py fetch` downloads full-text XML from Europe PMC. `scan` runs the detector (`scripts/detector.py`) on the Methods section and writes `public/reports.json`.
3. `scripts/citation_descendants.py` lists the papers citing each report (OpenAlex) and runs the same detector on their Methods (Europe PMC full text) to find those naming the same line: `public/descendants.json`, human labels in `data/descendants_review.csv`. `scripts/literature_trend.py` counts yearly Europe PMC mentions of SMMC-7721 and HL-7702 per 100,000 records: `public/literature_trend.json`.
4. The ledger pages read only the generated JSON in `public/`; no scan runs when a page loads. A paper checked on request (check bar or API) runs the same frozen engine once, in a Python serverless function (`api/engine.py`, about 1 to 40 s depending on the source), and the result is stored. Nothing on request is human-reviewed.

5. Weekly update: every Monday the scheduled job in `.github/workflows/ci.yml` runs `scripts/weekly_update.py`. It reads the papers first published in the last 8 days (Europe PMC: open-access journal articles and bioRxiv/medRxiv preprints with full text, top-ranked results, capped per run) with the same frozen engine, and adds the flagged ones to `public/reports.json` as "Weekly automatic scan, not human-reviewed". It never changes the statistics above, and never re-adds a ledger paper, a human-labelled false positive or a tuning paper (`data/tuning_ids.json`). Production is deployed by CLI: the job redeploys only when the repository variable `WEEKLY_DEPLOY` is `true` and the Vercel secrets are set.

## For editors: public API and open data

`GET /api/v1/check` returns the same diagnostic as the website, as JSON. No key, CORS open, GET only. The page [`/editors`](https://cellledger.vercel.app/editors) has a one-click "Try it". Give exactly one parameter:

| Parameter | Checks | Example |
|---|---|---|
| `cell` | a cell line by name, synonym, `CVCL_` accession or bank catalogue number | `?cell=SMMC-7721` |
| `doi`, `pmid`, `pmcid` | a paper | `?doi=10.1097/cad.0000000000001829` |
| `input` | a paper link or identifier | `?input=https://doi.org/...` |

```sh
curl -s "https://cellledger.vercel.app/api/v1/check?cell=SMMC-7721"
curl -s "https://cellledger.vercel.app/api/v1/check?doi=10.1097/cad.0000000000001829"
```

**Cell-line answer:** `status`, `matches[]` (name, Cellosaurus `accession`, `tier` and `tier_label`, `advice`, ICLAC table and ID, `authentic_stock`, claimed and actual identity, contaminating line), `did_you_mean`, `sources`.

**Paper answer:** `paper`, `report`, `verdict`, `findings[]` (the Methods sentence and flags), `citation_exposure` (OpenAlex, bibliographic attention, not confirmed reuse), `measured_precision`, `caveats`, `sources`. Every answer says whether a person reviewed it.

**Errors** are JSON with a 4xx status, an `error` message and a stable `code` (for example `invalid_input`, `not_found`, `no_open_fulltext`, `quota`); never a raw 500.

**Limits:** a paper not seen before runs the engine and uses the quotas of the check bar (10 new analyses per hour per client, 300 per day for the site); it is then added to the public ledger as "On request, not human-reviewed". Cell-line lookups and known papers are not limited this way.

**Open data:** [`/reports.json`](https://cellledger.vercel.app/reports.json) and [`/data/cell_lines_db.json`](https://cellledger.vercel.app/data/cell_lines_db.json), under the licences in "Sources and attribution".

## E-mail to authors: draft-only (human-in-the-loop)

CellLedger never sends e-mail automatically, on purpose, to avoid automated spam (decision of 13 December 2026, `SENDING_DISABLED` in `lib/mail/policy.ts`). The report page and the reviewer dashboard only prepare a polite draft to copy, shown next to the measured false-positive rate. Whoever sends it reads the paper first.

## After the contest: the ledger keeps watching

The problem did not end with the headlines, so the tool is built to keep running without a person at the keyboard.

- **Weekly watch.** Every Monday at 06:17 UTC, a GitHub Actions job (`.github/workflows/ci.yml`, `scripts/weekly_update.py`) reads the open-access papers and preprints first published in the last 8 days with the same frozen engine, and adds the flagged ones to `public/reports.json` as "Weekly automatic scan, not human-reviewed". The job runs the Python and Node tests first and commits nothing the site would refuse.
- **Always-on checks.** Anyone can audit a paper or a cell line at any time through the check bar or the public API; new on-request reports join the ledger with the label "On request, not human-reviewed".
- **Honest about what it is.** The ledger is refreshed weekly, not in real time. Weekly and on-request findings are never counted in the measured statistics, which describe the human-labelled scan only.
- **Open by design.** The data and the code are public, so editors, labs or other tools can reuse the ledger through `/reports.json` and `/api/v1/check`.
- **Limits of the deployment.** It runs on free tiers (Vercel, Upstash Redis, public APIs), so quotas apply and there is no uptime guarantee. The production site is deployed by hand from a clean export of `HEAD`; the weekly job redeploys it automatically only if the repository variable `WEEKLY_DEPLOY` is `true` and the Vercel secrets are set.

## Built, not shipped / Next steps

**Built during the hackathon, not in production:**
- **Engine v3** (`scripts/detector_v3.py`, `docs/ENGINE_V3.md`) fixes the measured v2 errors. On the same blind sample: 49/53 against 48/52 for v2. The difference is one paper, too small to claim an improvement, so v2 stays in production (`scripts/evaluate_v3.py`, `data/validation_metrics_v3.json`).
- **Census** (`scripts/census.py`): every database line searched in the NCBI PMC open-access subset (2025-2026) with the frozen engine. It would publish an absolute count (a lower bound) whose precision comes only from the human labels of `data/census_sample_30.csv`. **Not published: the site shows no census figure.**
- **Author e-mail sending** (`lib/mail/`): built, then switched off. Author e-mail is **draft-only by design (human-in-the-loop)**, to avoid automated spam.

**Next steps (not built):**

**Engine**
- A language-model second pass on the candidate sentences the rules already found, to separate real uses from criticism, data-only mentions and homonyms. It would be judged the same way as engine v3: on a fresh blind sample, with precision and missed uses reported with their intervals, and shipped only if it beats the current engine.
- Engine v3 (already written, `docs/ENGINE_V3.md`) once a larger blind sample can tell it apart from v2.
- Measure recall properly (only 12 miss checks so far) and publish the census (`scripts/census.py`) with its human-labelled precision.

**Author contact**
- A queue linked to the weekly watch that prepares the polite draft for each new detection, so a person can review and send it in a few clicks. The sending code exists but is switched off (`lib/mail/policy.ts`).
- We do **not** plan fully automatic e-mail: the measured precision is 92% (about 8 wrong detections in 100), so a person must read the paper before anyone is contacted.

**Coverage**
- More sources of full text, so preprints (about 7% have full text in Europe PMC) are covered better.
- Antibody and DNA-sequence identity checks, a browser extension and an editorial webhook, so a journal can check a manuscript at submission.

**Ideas welcome.** Open an [issue](https://github.com/Quantix-eng/cellledger/issues) to suggest a feature, report a wrong detection, or tell us about a cell line or a data source we miss.

## Limits

- Only the Methods section is scanned. Europe PMC has full text for a small share of preprints, so most detections are in journal articles, not preprints (`docs/INCIDENT_01_FAUX_POSITIFS.md`).
- A detection is a candidate for a human, not proof of contamination. Precision was measured by one labeller; recall is not measured.
- Mentions are not uses: literature counts on the site count papers that name a line.
- Data is refreshed by an offline scan (and a weekly job), not in real time.
- The ICLAC-derived fields are redistributed under CC BY-NC-ND 4.0 with attribution; permission request pending (see Sources).

## Run locally

Needs Node and Python 3. Copy `.env.example` to `.env.local` and fill only what you use (admin and storage variables are optional; e-mail stays disabled).

```sh
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt  # requirements.txt = deployed engine only
.venv/bin/python scripts/build_cell_lines_db.py     # needs the two raw files, kept out of the repo
.venv/bin/python -m unittest discover -s tests       # offline tests
.venv/bin/python scripts/audit_preprints.py fetch    # network, about 10 min
.venv/bin/python scripts/audit_preprints.py scan     # about 20 s
.venv/bin/python scripts/evaluate_validation.py      # metrics from the human labels
npm install && npm run dev                           # website
```

## Sources and attribution

Cell line data derived from Cellosaurus (CC BY 4.0) and cross-referenced with the ICLAC Register of Misidentified Cell Lines v14 (https://iclac.org/databases/cross-contaminations/), licensed under CC BY-NC-ND 4.0.

- Cellosaurus v57.0, https://www.cellosaurus.org/ (CC BY 4.0). Changes made: selection of lines with the status Contaminated, Misidentified or Misidentified/contaminated, alias rules for matching.
- ICLAC Register of Misidentified Cell Lines v14, https://iclac.org/databases/cross-contaminations/ (CC BY-NC-ND 4.0). Used to classify lines into Table 1 and Table 2; Table 3 (withdrawn) is ignored. One join key is corrected for U-87 MG (ICLAC-00535), documented in `scripts/build_cell_lines_db.py`. Permission request: on 13 December 2026 we wrote to ICLAC (`info@iclac.org`) to ask for permission to redistribute the derived, factual extract in `data/cell_lines_db.json`; no answer yet at the time of submission. We will remove or change the extract if ICLAC asks.
- **History note, stated openly:** the raw ICLAC file `Cross-Contaminations_v14_distribution.xlsx` was pushed by mistake by the auto-sync at 18:22 GMT on 12 December (commit `dd0d8a9`) and removed from tracking at 18:51 (commit `e19b56e`). It remains in the Git history because the contest forbids rewriting history. It is an unmodified copy, which CC BY-NC-ND 4.0 permits for non-commercial use with attribution (given above).
- Europe PMC REST API, https://europepmc.org/ (search and full text).
- NCBI PMC E-utilities and ID converter, https://pmc.ncbi.nlm.nih.gov/tools/developers/ (full text of a paper checked on request).
- bioRxiv / medRxiv API, https://api.biorxiv.org/ (latest version and published version of a preprint checked on request), and the preprint's public PDF on biorxiv.org / medrxiv.org when no full text exists elsewhere: one request with an identified User-Agent, stopped at the first refusal, read in memory and never stored. The site's XML and HTML pages are behind a bot challenge and are never fetched.
- OpenAlex, https://openalex.org/ (`cited_by_count`, shown as bibliographic attention, not confirmed reuse; the list of citing works, `filter=cites:`, for the one-level "Papers citing this one" section).
- NCBI PMC E-utilities (esearch, efetch), https://pmc.ncbi.nlm.nih.gov/tools/developers/ (census of 2025-2026 open-access papers).
- Oste DJ et al. Misspellings or "miscellings": Non-verifiable and unknown cell lines in cancer research publications. Int J Cancer 2024, https://doi.org/10.1002/ijc.34995 (tier "Non-verifiable identifier", curated in `data/non_verifiable_lines.json`).
- Prior work shown on `/methodology`: PCL_detector (RRID:SCR_027703); Eckmann P et al. 2025, arXiv:2507.17991; Babic Z et al., eLife 2019;8:e41676; Labbé C et al., PLoS ONE 2019 (Seek & Blastn).
- Horbach SPJM, Halffman W. The ghosts of HeLa: How cell line misidentification contaminates the scientific literature. PLoS ONE 2017;12(10):e0186281, https://doi.org/10.1371/journal.pone.0186281 (reference line of the home page chart).

## AI tools used

Declared in full, as the contest rules ask ("which tools and how"):

- **Claude Code (Anthropic: Opus, Sonnet, Haiku)**: architecture, Python and Next.js code, regression tests and critical review, often as parallel sub-agents. Commits written by an agent say so in their `Co-Authored-By` line.
- **Gemini and Perplexity**: initial literature search, an audit of the project's weaknesses, and the demo video script.
- **ElevenLabs**: the English voice-over of the demo video.
- **Git auto-sync loop** (not AI): commits and pushes every 15 minutes (`autosync` commits).

No AI model decides a flag: detection is deterministic, rule-based matching on the Methods section. Human decisions (scope, wording, licences) and all validation labels were made by the author (solo entry, initials LM in the label files).

## License

Code written during the hackathon: [MIT](LICENSE). Data keep their own licences: Cellosaurus CC BY 4.0, ICLAC v14 register CC BY-NC-ND 4.0 (see "Sources and attribution"). The MIT licence does not cover them.
