# CellLedger

**Open-Access Biomedical Literature & Cell-Line Integrity Watch.** Built for the BlindSpot Hackathon 2026: *After the headlines*.

Misidentified and cross-contaminated cell lines made headlines around 2017, and then the story left the news. The problem did not go away. CellLedger checks recent open-access papers (journal articles and bioRxiv/medRxiv preprints, 2025-2026, via Europe PMC) for cell lines listed in the ICLAC register v14 or flagged by Cellosaurus. It reads only the Methods section, quotes the exact sentence it matched, and tells a lab whether an authentic stock of the line exists.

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
4. `scripts/census.py` searches every database line in the NCBI PMC open-access subset (2025-2026) and runs the same frozen engine on each Methods section: `public/census.json`, an absolute count of engine detections (a lower bound). Its precision comes only from the human labels of `data/census_sample_30.csv`.
5. The Next.js site reads only the generated JSON in `public/`. No scan runs on request.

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
- ICLAC Register of Misidentified Cell Lines v14, https://iclac.org/databases/cross-contaminations/ (CC BY-NC-ND 4.0). Used to classify lines into Table 1 and Table 2; Table 3 (withdrawn) is ignored. One join key is corrected for U-87 MG (ICLAC-00535), documented in `scripts/build_cell_lines_db.py`.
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
