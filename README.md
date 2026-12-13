<div align="center">

<img src="public/brand/cellledger-logo.png" alt="CellLedger logo" width="120" height="120">

# CellLedger

**Open-Access Literature & Preprint Integrity Auditor**

*Built for the BlindSpot Hackathon 2026, theme: "After the headlines"*

### [🔬 Open the live site: cellledger.vercel.app](https://cellledger.vercel.app)

[Ledger](https://cellledger.vercel.app/dashboard) · [Check a cell line](https://cellledger.vercel.app/cell-line-check) · [Public API](https://cellledger.vercel.app/editors) · [Method and limits](https://cellledger.vercel.app/methodology)

No sign-in needed. Try it: [SMMC-7721 in the API](https://cellledger.vercel.app/api/v1/check?cell=SMMC-7721)

</div>

---

Misidentified and cross-contaminated cell lines made headlines around 2017, and then the story left the news. The problem did not go away. CellLedger checks recent open-access papers (journal articles and bioRxiv/medRxiv preprints, 2025-2026, via Europe PMC) for cell lines listed in the ICLAC register v14 or flagged by Cellosaurus. It reads only the Methods section, quotes the exact sentence it matched, and tells a lab whether an authentic stock of the line exists.

## What was built during the hackathon

| Area | Delivered |
|---|---|
| Data | A merged cell-line base from Cellosaurus v57.0 and ICLAC v14 (1,182 lines: 559 Table 1, 48 Table 2, 575 Cellosaurus only) plus 4 non-verifiable identifiers; a separate index of every other Cellosaurus line for "not flagged" answers |
| Detection engine | Rule-based detector with a written reason for every rejected candidate; frozen before the held-out papers were fetched. Engine v3 built and evaluated, not shipped |
| Evidence | A 50-row human-labelled sample, precision with Wilson intervals, a documented false-positive incident (`docs/INCIDENT_01_FAUX_POSITIFS.md`) |
| Ledger | 67 flagged papers in `public/reports.json`, each with the quoted Methods sentence, tier, STR contradiction candidates and citation exposure |
| On-demand audit | DOI, PMID, PMCID, link or PDF, through Europe PMC, NCBI PMC and bioRxiv/medRxiv, with quotas and cached failures |
| Tools for users | Pre-order cell-line check, evidence cards, public JSON API and open data |
| Operations | Weekly scan in GitHub Actions, CI (typecheck, 60 Node tests, 94 Python tests), CLI deployment from a clean export of `HEAD` |
| Honesty rules | Wording kept in one file (`lib/copy.ts`); e-mail to authors disabled; every number carries a source or the label "unverified" |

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

The detection rules were frozen in commit `9ff0f42` before 350 new papers were downloaded (340 journal articles, 10 preprints). One team member then labelled a sample of 50 detections and non-detections (`data/validation_sample_50.csv`). Computed by `scripts/evaluate_validation.py`, written to `data/validation_metrics.json`:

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

1. `scripts/build_cell_lines_db.py` merges the Cellosaurus OBO and the ICLAC v14 register into `data/cell_lines_db.json` (1,182 cell lines: 559 ICLAC Table 1, 48 ICLAC Table 2, 575 flagged by Cellosaurus only; plus 4 non-verifiable identifiers from Oste et al. 2024, `data/non_verifiable_lines.json`). The two raw files are not in this repository.
2. `scripts/audit_preprints.py fetch` downloads full-text XML from Europe PMC. `scan` runs the detector (`scripts/detector.py`) on the Methods section and writes `public/reports.json`.
3. `scripts/citation_descendants.py` lists the papers citing each report (OpenAlex) and runs the same detector on their Methods (Europe PMC full text) to find those naming the same line: `public/descendants.json`, human labels in `data/descendants_review.csv`. `scripts/literature_trend.py` counts yearly Europe PMC mentions of SMMC-7721 and HL-7702 per 100,000 records: `public/literature_trend.json`.
4. `scripts/census.py` searches every database line in the NCBI PMC open-access subset (2025-2026) and runs the same frozen engine on each Methods section. It would write `public/census.json`, an absolute count of engine detections (a lower bound) whose precision would come only from the human labels of `data/census_sample_30.csv`. **That file is not published yet, so the site shows no census figure.**
5. The ledger pages read only the generated JSON in `public/`; no scan runs when a page loads. A paper checked on request (check bar or API) runs the same frozen engine once, in a Python serverless function (`api/engine.py`, about 1 to 40 s depending on the source), and the result is stored. Nothing on request is human-reviewed.

**Engine versions.** Production uses engine v2 (`scripts/detector.py`). Engine v3 (`scripts/detector_v3.py`, `docs/ENGINE_V3.md`) fixes the measured v2 errors and was evaluated on a fresh blind sample: precision 49/53 against 48/52 for v2. The difference is one paper, too small to claim an improvement, so v2 stays in production for this submission (`scripts/evaluate_v3.py`, `data/validation_metrics_v3.json`).
6. Weekly update: every Monday the scheduled job in `.github/workflows/ci.yml` runs `scripts/weekly_update.py`. It reads the papers first published in the last 8 days (Europe PMC: open-access journal articles and bioRxiv/medRxiv preprints with full text, top-ranked results, capped per run) with the same frozen engine, and adds the flagged ones to `public/reports.json` as "Weekly automatic scan, not human-reviewed". It never changes the statistics above, and never re-adds a ledger paper, a human-labelled false positive or a tuning paper (`data/tuning_ids.json`). Production is deployed by CLI: the job redeploys only when the repository variable `WEEKLY_DEPLOY` is `true` and the Vercel secrets are set.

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

## E-mail to authors: disabled

CellLedger never sends e-mail (decision of 13 December 2026, `SENDING_DISABLED` in `lib/mail/policy.ts`). The report page and the reviewer dashboard only prepare a polite draft to copy, shown next to the measured false-positive rate. Whoever sends it reads the paper first.

## After the contest: the ledger keeps watching

The problem did not end with the headlines, so the tool is built to keep running without a person at the keyboard.

- **Weekly watch.** Every Monday at 06:17 UTC, a GitHub Actions job (`.github/workflows/ci.yml`, `scripts/weekly_update.py`) reads the open-access papers and preprints first published in the last 8 days with the same frozen engine, and adds the flagged ones to `public/reports.json` as "Weekly automatic scan, not human-reviewed". The job runs the Python and Node tests first and commits nothing the site would refuse.
- **Always-on checks.** Anyone can audit a paper or a cell line at any time through the check bar or the public API; new on-request reports join the ledger with the label "On request, not human-reviewed".
- **Honest about what it is.** The ledger is refreshed weekly, not in real time. Weekly and on-request findings are never counted in the measured statistics, which describe the human-labelled scan only.
- **Open by design.** The data and the code are public, so editors, labs or other tools can reuse the ledger through `/reports.json` and `/api/v1/check`.
- **Limits of the deployment.** It runs on free tiers (Vercel, Upstash Redis, public APIs), so quotas apply and there is no uptime guarantee. The production site is deployed by hand from a clean export of `HEAD`; the weekly job redeploys it automatically only if the repository variable `WEEKLY_DEPLOY` is `true` and the Vercel secrets are set.

## Roadmap and ideas (not built yet)

These are directions we are considering, not promises. Nothing here is in the deployed site.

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
- Europe PMC REST API, https://europepmc.org/ (search and full text).
- NCBI PMC E-utilities and ID converter, https://pmc.ncbi.nlm.nih.gov/tools/developers/ (full text of a paper checked on request).
- bioRxiv / medRxiv API, https://api.biorxiv.org/ (latest version and published version of a preprint checked on request), and the preprint's public PDF on biorxiv.org / medrxiv.org when no full text exists elsewhere: one request with an identified User-Agent, stopped at the first refusal, read in memory and never stored. The site's XML and HTML pages are behind a bot challenge and are never fetched.
- OpenAlex, https://openalex.org/ (`cited_by_count`, shown as bibliographic attention, not confirmed reuse; the list of citing works, `filter=cites:`, for the one-level "Papers citing this one" section).
- NCBI PMC E-utilities (esearch, efetch), https://pmc.ncbi.nlm.nih.gov/tools/developers/ (census of 2025-2026 open-access papers).
- Oste DJ et al. Misspellings or "miscellings": Non-verifiable and unknown cell lines in cancer research publications. Int J Cancer 2024, https://doi.org/10.1002/ijc.34995 (tier "Non-verifiable identifier", curated in `data/non_verifiable_lines.json`).
- Prior work shown on `/methodology`: PCL_detector (RRID:SCR_027703); Eckmann P et al. 2025, arXiv:2507.17991; Babic Z et al., eLife 2019;8:e41676; Labbé C et al., PLoS ONE 2019 (Seek & Blastn).
- Horbach SPJM, Halffman W. The ghosts of HeLa: How cell line misidentification contaminates the scientific literature. PLoS ONE 2017;12(10):e0186281, https://doi.org/10.1371/journal.pone.0186281 (reference line of the home page chart).

## AI tools used

This project was built with Claude Code (Anthropic Claude models) for code, data scripts and documentation. Human decisions (scope, wording, licence) and all validation labels were made by the team. Commits written by an agent say so in their `Co-Authored-By` line.
