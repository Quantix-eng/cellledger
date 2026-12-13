# Detection engine v3

Written for: the CellLedger team, coding agents, and anyone who checks our numbers (judges included).

Engine v3 (`scripts/detector_v3.py`) replaces v2 (`scripts/detector.py`, frozen in commit `9ff0f42`) only once it has been measured on papers that nobody looked at while writing it. Until then, v2 stays in production and every published number describes v2.

## 1. Why a v3

We replayed v2, unchanged, on the 306 v2 held-out papers and the 403 tuning papers, then compared it with the human labels in `data/validation_sample_50.csv`. Errors found:

| v2 error | Example (real sentence) | Size on the v2 data |
|---|---|---|
| Sentence split after abbreviations | `L-02 cells (Cat.` / `No.` / `CL-0111; Procell ... were cultured.` | 643 of 24,078 held-out sentences end on an abbreviation, at least 265 inside "Cat. No." |
| Criticism words too broad | `C6 and U-87 MG cells were cultured ..., and the medium was replaced` -> FALSE_POSITIVE_AVOIDED | 1 of 4 "avoided" findings |
| Lists not recognised | U-937 in `cell lines was tested: KG-1, ..., U-937` (the labelled false negative) | — |
| Species window of ±60 characters | `fetal bovine serum (FBS), while L-02 cells` -> species contradiction | 31 species rejections, 4 Table 1/2 lines lost at paper level |
| `LO2` (common spelling of L-02) blocked by the letter + digit rule | `The normal human hepatic cell line LO2 ... purchased from Pricella` | 2 papers |
| Data mentions read as use | `the U87 cell line is part of the DepMap dataset` | 2 of the 3 labelled false positives |
| Literature-search papers read as use | meta-research paper listing HeLa-contaminated lines | 1 of the 3 labelled false positives |
| STR negation too narrow | `A validated STR reference profile does not exist` -> IMPOSSIBLE_STR_CLAIM | the labelled STR false positive (precision 1 of 2) |

## 2. What v3 changes

| # | Change | Fixes |
|---|---|---|
| 1 | Sentence splitter keeps `Cat. No.`, `Co., Ltd.`, `et al. (2020)`, `Fig.`, `St. Louis` together | split source evidence |
| 2 | Criticism vocabulary narrowed (misidentified, contaminated, ICLAC, HeLa derivative...). A sentence that criticises the line **and** uses it (cultured, treated, purchased...) is a use, flagged `ACKNOWLEDGED_BY_AUTHORS` | "medium was replaced"; papers that use a line knowing it is problematic |
| 3 | Enumeration parser: each list member gets the evidence of the list head (`cell lines ... :`) or tail (`... cells`); `/` separates two names | U-937 panel, `U87 and LN229 cells`, `HepG2/SMMC-7721` |
| 4 | Species check reads only the words attached to the mention, after removing reagents (`fetal bovine serum`, `goat anti-mouse`) and xenograft hosts (`cells/mouse`, `nude mice`); `human` written next to the name wins | FBS and xenograft rejections |
| 5 | Derived names (`SMMC-7721-shNC`, `-luc`, `-GFP`, `-DDP`, `-R`) count as the parent line, listed in `derived_names` | knock-down and resistant sublines |
| 6 | Strict aliases: codes of 4+ characters with letters and digits (U-937, HEp-2, BT20) accept any experimental verb (infected, injected...) as context; 2 letters + 1 digit (LO2) need a cell noun or a cell-line list and a culture word in the same sentence | `infected HEp-2 cells`, `LO2` |
| 7 | `DATA_ONLY_MENTION` (DepMap, CCLE, GEO, cross-validation... and no wet-lab word): severity `info`, never counted | 2 labelled false positives |
| 8 | `STUDIED_NOT_USED`: mention inside a literature-search paragraph (search terms, PubMed, systematic review): `info` | 1 labelled false positive |
| 9 | STR: explicit STR / short tandem repeat / DNA fingerprinting only ("authenticated" alone no longer counts); wider negation (could not, not available, does not exist); "STR revealed ... HeLa" means the authors found the problem: no flag | labelled STR false positive |
| 10 | Source evidence: catalogue numbers and a closing parenthesis (`type 2 (HEp-2) cells (CCL-23 ATCC)`, `U87 human glioblastoma cells (AddexBio, catalog number ...)`) | — |
| 11 | Methods headings `Experimental` and `Protocol` (in `audit_preprints.extract_methods(extended=True)`) | 2 experimental papers had no recognised Methods |

Each `info` finding also keeps `FALSE_POSITIVE_AVOIDED`, so every existing consumer (statistics, UI, citing papers) keeps treating it as "not counted".

## 3. Decisions (2026-12-13)

- **Acknowledged use** (user): a paper that names the problem but still uses the line is shown as a use, with the note that the authors acknowledge it.
- **Papers without a Methods heading** (analysis, user delegated the choice): of the 40 v2 held-out papers without one, 38 are reviews, editorials, corrections or notices; 2 are experimental papers titled "Experimental" and "Protocol". v3 adds these two headings and still never scans the introduction, results or discussion: scanning them would mostly add mentions of prior work.
- **Data-only mentions** (analysis, user delegated the choice): not counted, not listed in the ledger, kept in the report as `info` with `DATA_ONLY_MENTION`. A dataset row named after a misidentified line is a problem too, but it is not what CellLedger claims to detect (use of the cells).

## 4. Results on the design data (NOT a measurement)

The tuning set and the v2 held-out set were both read while writing v3: they are design data for v3. These numbers only show that v3 does what it was written to do. Reproduce with `python scripts/eval_engine.py --examples 20`.

| Set | Papers flagged v2 -> v3 | Findings v2 -> v3 | Lost | Gained | Human labels contradicted |
|---|---|---|---|---|---|
| v2 held-out (306 papers with Methods) | 66 -> 68 | 74 -> 77 | 5 (all 5 are the labelled false positives) | 8 (U-937, LO2 x2, L-02, U-87 MG x2, HEp-2, EPC) | 0 of 46 |
| tuning (403) | 16 -> 16 | 16 -> 16 | 0 | 0 | — |

The labelled STR false positive (HL-7702) loses its flag; the other STR flags are unchanged.

## 5. Measurement protocol (what decides the switch)

1. Freeze: the commit that adds this file and `scripts/detector_v3.py`. No rule changes after it without a new held-out set.
2. Fresh papers: `scripts/fetch_heldout_v3.py` (seeded, uniform random publication days, excludes every paper seen before; ids in `data/heldout_v3_ids.json`).
3. Blind labels: `scripts/build_v3_sample.py` writes `data/validation_v3_sample.csv`. Each row is a (paper, cell line) pair taken from the union of v2 and v3 detections plus names that both engines rejected. The sheet never says which engine accepted what. A person labels it (`human-request.md`).
4. Metrics: `scripts/evaluate_v3.py` -> `data/validation_metrics_v3.json`: precision of v2 and v3 on the same pairs, relative recall (share of confirmed uses each engine finds), STR flag precision, Wilson 95% intervals.
5. Switch rule: v3 replaces v2 only if, on the fresh set, its precision is at least v2's and it finds at least as many confirmed uses. Otherwise v2 stays and v3 stays documented here.

## 6. Switch steps (only if the rule of section 5 is met)

One setting selects the engine everywhere: `CELLLEDGER_ENGINE` (`2` by default, `3` for v3), read by `scripts/audit_preprints.py`. It also switches the Methods headings (`EXTENDED_METHODS`), the on-demand audit (`engine_api.py`, `paper_fetch.py`) and the citing-papers lookup (`citing_api.py`, `citation_descendants.py`). The test suite passes under both values.

1. Offline: `CELLLEDGER_ENGINE=3 python scripts/audit_preprints.py scan`, then the citing-papers job, with the same setting.
2. Vercel: add `CELLLEDGER_ENGINE=3` to the project environment and redeploy (the engine function bundles `scripts/*.py`).
3. Published precision: `data/validation_metrics_v3.json` (fresh set) for the engine in production; the v2 numbers stay as history on `/methodology`.
4. The census (`scripts/census.py`) has human labels drawn from v2 output: run it with `CELLLEDGER_ENGINE=2` until it is re-sampled.
5. `tests/test_audit.py` keeps testing v2 (history); `tests/test_detector_v3.py` tests v3.

## 7. Not done yet

- Homonym resolution from the context (`human hepatocyte L-02` vs the homonym CVCL_YD61): every L-02 still says "verify the accession".
- Tables placed in `<floats-group>` and cited from Methods are not read (not measured).
- `scripts/build_cell_lines_db.py` reads the system word list (`/usr/share/dict/words`), so alias modes can differ between machines.
- Recall is still relative (among names present in Methods), not absolute.
