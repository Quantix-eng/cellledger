#!/usr/bin/env python3
"""Build data/cell_lines_db.json from the Cellosaurus OBO + the ICLAC v14 register.

Inputs (both stay OUT of the public repo, see .gitignore):
  - cellosaurus.obo.txt                       (Cellosaurus, CC BY 4.0)
  - Cross-Contaminations_v14_distribution.xlsx (ICLAC register v14; read in memory only)

Output (committed): data/cell_lines_db.json

Tiers:
  CRITICAL_NO_STOCK          ICLAC Table 1
  ACTIONABLE_REPLACEMENT     ICLAC Table 2
  CELLOSAURUS_CONTAMINATED   Cellosaurus says Contaminated / Misidentified, not in ICLAC v14 Table 1/2
  NON_VERIFIABLE             identifier with no established cell line behind it (Oste et al. 2024, Int J Cancer),
                             curated in data/non_verifiable_lines.json; accession "NV_<name>", not a Cellosaurus AC
ICLAC Table 3 (withdrawn) entries are dropped entirely, even if Cellosaurus still flags them.

Usage:
  python scripts/build_cell_lines_db.py [--obo PATH] [--iclac PATH] [--out PATH]
"""
import argparse
import collections
import datetime
import json
import re
import sys
import unicodedata
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
SCHEMA_VERSION = 2  # 2: iclac_facts per entry + meta.schema_version
EXPECTED = {"table1": 560, "table2": 48}  # from team notes, checked against the file

# Only these Cellosaurus statuses count (explicit contamination / misidentification).
# Everything else (Partially/Probably/Possibly..., Misclassified, Retracted, virus...) is excluded.
ACCEPTED_STATUS = {"contaminated", "misidentified", "misidentified/contaminated"}

BANKS = {"ATCC": "ATCC", "DSMZ": "DSMZ", "ECACC": "ECACC", "JCRB": "JCRB", "RCB": "RIKEN"}
SEX_SUBSETS = {"Male": "Male", "Female": "Female", "Mixed_sex": "Mixed", "Sex_ambiguous": "Ambiguous",
               "Sex_unspecified": "Unspecified"}
COMMENT_LABELS = (
    "Registration|Population|Transformant|Omics|Derived from site|Characteristics|From|Group|Part of|"
    "Doubling time|Sequence variation|Genetic integration|Knockout cell|Monoclonal antibody isotype|"
    "Monoclonal antibody target|Discontinued|Selected for resistance to|Senescence|Miscellaneous|Cell type|"
    "Donor information|Karyotypic information|Breed/subspecies|Virology|Caution|Anecdotal|HLA typing|"
    "Microsatellite instability|Misspelling|Biotechnology|Problematic cell line"
)
LABEL_RE = re.compile(r"\s(?:%s):\s" % COMMENT_LABELS)


# ----------------------------------------------------------------------------- ICLAC (in memory)
def norm_ac(text):
    """Normalise a cell containing Cellosaurus ACs: NFKC fixes the full-width underscore."""
    t = unicodedata.normalize("NFKC", str(text or ""))
    return re.findall(r"CVCL_[A-Z0-9]+", t.upper())


def parse_stock(text):
    """'JCRB (JCRB0625); RIKEN (RCB1976)' -> [{'bank','id'}]. Free-text institutions are dropped."""
    out = []
    for part in re.split(r"[;\n]", str(text or "")):
        m = re.match(r"\s*(ATCC|DSMZ|ECACC|JCRB|RIKEN|KCB)\s*\(([^)]+)\)", part)
        if m:
            out.append({"bank": m.group(1), "id": m.group(2).strip()})
    return out


def cell(r, col, name):
    """One ICLAC cell as clean text, or None. 'None' and empty cells are None; 'Unknown' is kept."""
    v = r[col[name]] if name in col else None
    t = re.sub(r"\s+", " ", unicodedata.normalize("NFKC", str(v or ""))).strip()
    return None if t in ("", "None") else t


def iclac_facts(r, col):
    """Factual columns only (user decision 2026-12-12): claimed vs actual identity, contaminating line,
    who reported it and the reference IDs. The free-text 'Notes' column is NOT carried (CC BY-NC-ND:
    the UI links to the register instead)."""
    refs = cell(r, col, "Reference PubMed ID") or ""
    contaminant_ac = col.get("Contaminating Cell Line, Cellosaurus AC")
    return {
        "claimed_species": cell(r, col, "Claimed Species"),
        "claimed_cell_type": cell(r, col, "Claimed Cell Type"),
        "contaminating_line": cell(r, col, "Contaminating Cell Line"),
        "contaminating_ac": norm_ac(r[contaminant_ac]) if contaminant_ac is not None else [],
        "actual_species": cell(r, col, "Actual Species"),
        "actual_cell_type": cell(r, col, "Actual Cell Type"),
        "reported_by": cell(r, col, "Misidentification Reported By"),
        "reference_pubmed": list(dict.fromkeys(re.findall(r"(?<![\d.])\d{6,9}(?![\d.])", refs))),
        "reference_doi": list(dict.fromkeys(re.findall(r"10\.\d{4,9}/[^\s;,]+", refs))),
    }


def load_iclac(path):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    tables = {}
    for ws in wb.worksheets:
        title = ws.title.lower()
        key = "table1" if "table 1" in title else "table2" if "table 2" in title else \
              "table3" if "withdrawn" in title else None
        if not key:
            continue
        rows = list(ws.iter_rows(values_only=True))
        h = next(i for i, r in enumerate(rows) if r and str(r[0]).strip() == "Misidentified Cell Line")
        hdr = [str(c).replace("\n", " ").strip() if c is not None else "" for c in rows[h]]
        col = {n: i for i, n in enumerate(hdr)}
        ac_col = next(i for n, i in col.items() if n.startswith("Misidentified Cell Line,"))
        recs = []
        for r in rows[h + 1:]:
            if r[0] is None or not str(r[0]).strip():
                continue
            recs.append({
                "name": str(r[0]).strip(),
                "iclac_id": str(r[col["Registration ID"]]).strip(),
                "acs": norm_ac(r[ac_col]),
                "stock": parse_stock(r[col["Authentic Stock Location"]]) if "Authentic Stock Location" in col else [],
                "homonym_tag": "Multiple cell lines with same name" in str(r[0]),
                "facts": iclac_facts(r, col),
            })
        tables[key] = recs
    for k, n in EXPECTED.items():
        got = len(tables.get(k, []))
        if got != n:
            sys.exit(f"ICLAC {k}: expected {n} rows, found {got}. Stop and check the file.")
    return tables


# Join-key corrections, one per ICLAC row, each checked against the file before it is applied.
# ICLAC-00535: the register names the line "U-87 MG (U-87 MG Uppsala)" and puts CVCL_GP63 in BOTH AC columns.
# CVCL_GP63 is the authentic Uppsala original (no Cellosaurus problematic flag). The stock in circulation is
# U-87MG ATCC (CVCL_0022, ATCC HTB-14), which Cellosaurus flags "Misidentified" with this same ICLAC id and
# describes as "not the original glioblastoma cell line established in 1968 at the University of Uppsala".
# Without the fix the Table 2 tier sits on the authentic line and the misidentified stock falls to tier 3.
ICLAC_AC_CORRECTIONS = {
    "ICLAC-00535": {"table": "table2", "from": "CVCL_GP63", "to": "CVCL_0022",
                    "reason": "ICLAC gives the authentic Uppsala original (CVCL_GP63) in both AC columns; the "
                              "misidentified stock in circulation is U-87MG ATCC (CVCL_0022), flagged by "
                              "Cellosaurus with the same ICLAC id"},
}


def apply_ac_corrections(t1, t2):
    tabs = {"table1": t1, "table2": t2}
    done = []
    for rid, fx in ICLAC_AC_CORRECTIONS.items():
        tab = tabs[fx["table"]]
        rec = tab.get(fx["from"])
        if not rec or rec["iclac_id"] != rid or fx["to"] in tab:
            sys.exit(f"AC correction {rid} no longer matches the ICLAC file. Stop and check it by hand.")
        del tab[fx["from"]]
        rec["acs"] = [fx["to"]]
        if rec.get("facts") and rec["facts"].get("contaminating_ac") == [fx["from"]]:
            rec["facts"]["contaminating_ac"] = []  # pointed at the authentic line, not at a contaminant
        tab[fx["to"]] = rec
        done.append({"iclac_id": rid, **fx})
    return done


# ----------------------------------------------------------------------------- OBO
def norm_key(s):
    return re.sub(r"[\s\-_]", "", s).lower()


BRACKET = re.compile(r"\s*\[([^\]]*)\]\s*$")


def clean_name(n):
    """Cellosaurus adds '[disambiguation]' to names that collide: strip it for matching."""
    return BRACKET.sub("", n).strip()


# Aliases never used for matching, with the reason (documented in docs/INCIDENT_01_FAUX_POSITIFS.md).
CURATED_OFF = {
    "HEK": "in practice 'HEK' almost always means HEK293, which is not this ICLAC line",
    "Human embryonic kidney": "descriptive phrase, used for HEK293",
    "human embryonic kidney": "descriptive phrase, used for HEK293",
}


def load_words():
    """System word list (macOS/Linux). Missing file -> empty set (rules still work, less strict)."""
    for p in ("/usr/share/dict/words", "/usr/dict/words"):
        try:
            return {w.strip().lower() for w in open(p, encoding="utf-8", errors="ignore") if w.strip()}
        except OSError:
            continue
    return set()


def alias_mode(alias, words):
    """off = never matched; strict = exact case + strong context; normal = case/separator-insensitive."""
    compact = alias.replace(" ", "")
    if re.fullmatch(r"[\d.\-/]+", compact):
        return "off", "numbers only (years, references, wavelengths)"
    toks = alias.split()
    is_dict = bool(toks) and all(re.fullmatch(r"[A-Za-z]+", t) and t.lower() in words for t in toks)
    if is_dict and len(toks) >= 2 and len(alias) >= 12 and not re.search(r"[A-Z]{2}", alias):
        return "off", "descriptive phrase made of common words"
    if len(compact) <= 5:
        return "strict", "short name (5 characters or fewer)"
    if is_dict:
        return "strict", "common English word"
    return "normal", ""


def iter_terms(path):
    cur = None
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            if line.startswith("[Term]"):
                if cur:
                    yield cur
                cur = {"syn": [], "xref": [], "subset": [], "comments": []}
            elif cur is None or line.startswith("!") or not line.strip():
                continue
            elif line.startswith("id: "):
                cur["id"] = line[4:].strip()
            elif line.startswith("name:"):
                cur["name"] = line[5:].strip()
            elif line.startswith("synonym:"):
                m = re.match(r'synonym: "(.*)" [A-Z]+', line)
                if m:
                    cur["syn"].append(m.group(1))
            elif line.startswith("subset: "):
                cur["subset"].append(line[8:].strip())
            elif line.startswith("xref: "):
                cur["xref"].append(line[6:].strip())
            elif line.startswith("comment: "):
                cur["comments"].append(line[9:].strip().strip('"'))
            elif line.startswith("relationship: derived_from"):
                cur["parent"] = line.split()[2]
        if cur:
            yield cur


def problematic(term):
    """Return (status_raw, evidence_text, pubmed_ids, iclac_id) or None."""
    for c in term["comments"]:
        m = re.search(r"Problematic cell line: ([^.]*)\.\s?(.*)", c)
        if not m:
            continue
        status, rest = m.group(1).strip(), m.group(2)
        cut = LABEL_RE.search(" " + rest)
        evidence = (" " + rest)[:cut.start()].strip() if cut else rest.strip()
        pm = sorted(set(re.findall(r"PubMed=(\d+)", evidence)))
        ic = re.search(r"ICLAC-\d+", c)
        return status, evidence[:500], pm, ic.group(0) if ic else None
    return None


NV_PATH = ROOT / "data" / "non_verifiable_lines.json"


def load_non_verifiable(name_index, db_acs, db_alias_keys, words):
    """Tier NON_VERIFIABLE (user decision 2026-12-13): identifiers that Oste et al. 2024 (Int J Cancer,
    doi 10.1002/ijc.34995) could not match to any established cell line. Input: data/non_verifiable_lines.json.
    A name that Cellosaurus or the database already knows is refused: it would make existing matches ambiguous."""
    src = json.loads(NV_PATH.read_text(encoding="utf-8"))
    out = []
    for line in src["lines"]:
        ac = "NV_" + line["name"]
        assert ac not in db_acs, ac
        match_aliases = []
        for n in line["aliases"]:
            k = norm_key(n)
            if name_index.get(k) or k in db_alias_keys:
                sys.exit(f"{n}: already a Cellosaurus name or database alias; remove it from {NV_PATH.name}")
            mode, reason = alias_mode(n, words)
            match_aliases.append({"text": n, "mode": mode, "reason": reason, "misspelling": False,
                                  "shared_outside_db": [], "shared_inside_db": []})
        out.append({
            "ac": ac, "pubmed_refs_in_cellosaurus": 0, "name": line["name"], "aliases": line["aliases"],
            "strict_aliases": [], "shared_aliases": {}, "disambiguation": None, "homonym": False,
            "misspellings": [], "match_aliases": match_aliases, "tier": "NON_VERIFIABLE",
            "cellosaurus_status": None, "cellosaurus_evidence": None,
            "evidence_pubmed": [src["source"]["pmid"]], "via_parent_line": False,
            "iclac_id": None, "iclac_table": None, "authentic_stock": [], "iclac_facts": None,
            # The papers present these lines as human; no record exists to confirm it. Needed so that a
            # "mouse"/"rat" context still rejects the name (scripts/detector.py, species rule).
            "species": [{"taxid": 9606, "label": "Homo sapiens", "note": "claimed by the papers, not verified"}],
            "sex": None, "disease": [], "catalogue": [],
            "non_verifiable": {"citation": src["source"]["citation"], "doi": src["source"]["doi"],
                               "pmid": src["source"]["pmid"]},
        })
    return {"entries": out, "source": {**src["source"], "not_added": src["selection"]["not_added"]}}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--obo", default=str(ROOT / "cellosaurus.obo.txt"))
    ap.add_argument("--iclac", default=str(ROOT / "Cross-Contaminations_v14_distribution.xlsx"))
    ap.add_argument("--out", default=str(ROOT / "data" / "cell_lines_db.json"))
    a = ap.parse_args()

    iclac = load_iclac(a.iclac)
    words = load_words()
    t1, t2, t3 = ({ac: r for r in iclac[k] for ac in r["acs"]} for k in ("table1", "table2", "table3"))
    applied_fixes = apply_ac_corrections(t1, t2)
    # an AC in Table 3 only is dropped; one in T1/T2 wins over T3
    withdrawn_only = {ac for ac in t3 if ac not in t1 and ac not in t2}

    # Pass 1: stream the OBO, keep a global name index (for homonyms) and candidates.
    name_index = collections.defaultdict(set)
    pubmed_count = {}
    candidates = {}
    status_counter = collections.Counter()
    n_terms = 0
    obo_version = None
    for t in iter_terms(a.obo):
        n_terms += 1
        ac = t["id"]
        pubmed_count[ac] = sum(x.startswith("PubMed:") for x in t["xref"])
        for n in [t.get("name", "")] + t["syn"]:
            if n:
                name_index[norm_key(clean_name(n))].add(ac)
        p = problematic(t)
        if p:
            status_counter[p[0]] += 1
        in_iclac = ac in t1 or ac in t2
        ok_cello = bool(p) and p[0].lower() in ACCEPTED_STATUS
        if ac in withdrawn_only:
            continue
        if in_iclac or ok_cello:
            candidates[ac] = (t, p)
    with open(a.obo, encoding="utf-8") as fh:
        for line in fh:
            if line.startswith("data-version:"):
                obo_version = line.split(":", 1)[1].strip()
            if line.startswith("date:"):
                obo_date = line.split(":", 1)[1].strip()
                break

    missing_acs = sorted((set(t1) | set(t2)) - set(candidates))
    entries = []
    for ac, (t, p) in sorted(candidates.items()):
        status, evidence, pubmed, obo_iclac = p if p else (None, None, [], None)
        raw_name = t.get("name", "")
        bm = BRACKET.search(raw_name)
        name = clean_name(raw_name)
        disambiguation = bm.group(1) if bm else None
        aliases = []
        for n in [name] + [clean_name(x) for x in t["syn"]]:
            if n and n not in aliases:
                aliases.append(n)
        miss = []
        for c in t["comments"]:
            miss += re.findall(r"Misspelling: ([^;]+);", c)
        miss = sorted(set(m.strip() for m in miss))
        strict = [n for n in aliases if len(n.replace(" ", "")) < 4 or n.replace(" ", "").isdigit()]
        shared = {}
        match_aliases = []
        for n in aliases + [m for m in miss if m not in aliases]:
            others = sorted(name_index[norm_key(n)] - {ac})
            if others and n in aliases:
                shared[n] = others[:3]
            mode, reason = alias_mode(n, words)
            outside = [o for o in others if o not in candidates]
            own = pubmed_count.get(ac, 0)
            dom = max(outside, key=lambda o: pubmed_count.get(o, 0), default=None)
            if mode != "off" and dom and pubmed_count.get(dom, 0) >= 20 and pubmed_count[dom] >= 3 * max(own, 1):
                mode, reason = "off", (f"a much more cited homonym exists ({dom}: {pubmed_count[dom]} PubMed refs "
                                       f"in Cellosaurus vs {own})")
            elif mode != "off" and n not in aliases and outside:
                mode, reason = "off", "Cellosaurus misspelling that is also the name of another line"
            if n in CURATED_OFF:
                mode, reason = "off", CURATED_OFF[n]
            match_aliases.append({
                "text": n, "mode": mode, "reason": reason, "misspelling": n not in aliases,
                # shared with a Cellosaurus line that is NOT in this database -> may be a clean homonym
                "shared_outside_db": [o for o in others if o not in candidates][:3],
                "shared_inside_db": [o for o in others if o in candidates][:3],
            })
        iclac_rec = t1.get(ac) or t2.get(ac)
        tier = "CRITICAL_NO_STOCK" if ac in t1 else "ACTIONABLE_REPLACEMENT" if ac in t2 \
            else "CELLOSAURUS_CONTAMINATED"
        # catalogue numbers
        disc = set()
        for c in t["comments"]:
            for m in re.finditer(r"Discontinued: ([A-Za-z_]+); ([^;]+); true", c):
                disc.add((m.group(1), m.group(2).strip()))
        cat = []
        for x in t["xref"]:
            pre, _, val = x.partition(":")
            if pre in BANKS:
                cat.append({"bank": BANKS[pre], "id": val.strip(), "discontinued": (pre, val.strip()) in disc})
        taxa, disease = [], []
        for x in t["xref"]:
            m = re.match(r"NCBI_TaxID:(\d+) ! (.*)", x)
            if m:
                taxa.append({"taxid": int(m.group(1)), "label": m.group(2)})
            m = re.match(r"(NCIt|ORDO):(\S+) ! (.*)", x)
            if m and len(disease) < 5:
                disease.append({"source": m.group(1), "id": m.group(2), "label": m.group(3)})
        sex = next((SEX_SUBSETS[s] for s in t["subset"] if s in SEX_SUBSETS), None)
        entry = {
            "ac": ac,
            "pubmed_refs_in_cellosaurus": pubmed_count.get(ac, 0),
            "name": name,
            "aliases": aliases,
            "strict_aliases": strict,
            "shared_aliases": shared,
            "disambiguation": disambiguation,
            "homonym": bool(shared.get(name)) or bool(disambiguation) or bool(iclac_rec and iclac_rec["homonym_tag"]),
            "misspellings": miss,
            "match_aliases": match_aliases,
            "tier": tier,
            "cellosaurus_status": status,
            "cellosaurus_evidence": evidence,
            "evidence_pubmed": pubmed,
            "via_parent_line": bool(evidence and evidence.startswith("Parent cell line")),
            "iclac_id": (iclac_rec or {}).get("iclac_id") or obo_iclac,
            "iclac_table": 1 if ac in t1 else 2 if ac in t2 else None,
            "authentic_stock": (iclac_rec or {}).get("stock", []) if ac in t2 else [],
            # ICLAC v14 factual columns (Table 1 and 2 only); null for Cellosaurus-only entries.
            "iclac_facts": iclac_rec["facts"] if iclac_rec else None,
            "species": taxa,
            "sex": sex,
            "disease": disease,
            "catalogue": cat,
        }
        entries.append(entry)

    nv = load_non_verifiable(name_index, {e["ac"] for e in entries}, {norm_key(a["text"]) for e in entries
                                                                      for a in e["match_aliases"]}, words)
    entries += nv["entries"]
    tiers = collections.Counter(e["tier"] for e in entries)
    meta = {
        # Bump with lib/cell-lines.ts (frontend) when the shape of an entry changes.
        "schema_version": SCHEMA_VERSION,
        "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "sources": [
            {"name": "Cellosaurus", "version": obo_version, "date": obo_date, "license": "CC BY 4.0",
             "url": "https://www.cellosaurus.org/", "note": "Extract with changes: filtered and re-structured."},
            {"name": "ICLAC Register of Misidentified Cell Lines", "version": "14",
             "url": "https://iclac.org/databases/cross-contaminations/",
             "citation": "Capes-Davis A et al. (2010) Check your cultures! A list of cross-contaminated or "
                         "misidentified cell lines. Int J Cancer 127(1):1-8. PMID 20143388",
             "license": "CC BY-NC-ND 4.0",
             "note": "Raw file is not redistributed. Carried here: the table membership (1/2), the registration ID, "
                     "catalogue references of authentic stocks, and the factual columns (claimed and actual species "
                     "and cell type, contaminating line, reported by, reference PubMed IDs). The Notes column is "
                     "not carried: read it on the register."},
        ],
        "selection_rules": {
            "cellosaurus_statuses_kept": sorted(ACCEPTED_STATUS),
            "cellosaurus_statuses_seen": dict(status_counter.most_common()),
            "iclac_table3_dropped": True,
            "strict_alias_rule": "alias shorter than 4 characters (spaces ignored) or all digits",
            "match_alias_modes": "off = numbers only, descriptive common-word phrase, curated list; strict = 5 characters "
                                 "or fewer or a common English word; normal = the rest. Misspellings listed by "
                                 "Cellosaurus are matchable too.",
        },
        "counts": {
            "terms_in_obo": n_terms,
            "entries": len(entries),
            "by_tier": dict(tiers),
            "iclac_table1_rows": len(iclac["table1"]),
            "iclac_table2_rows": len(iclac["table2"]),
            "iclac_table3_rows": len(iclac["table3"]),
            "iclac_acs_missing_from_obo": missing_acs,
            "iclac_ac_corrections": applied_fixes,
            "entries_with_homonym_flag": sum(e["homonym"] for e in entries),
            "entries_with_strict_alias": sum(bool(e["strict_aliases"]) for e in entries),
            "entries_via_parent_line": sum(e["via_parent_line"] for e in entries),
            "non_verifiable_entries": len(nv["entries"]),
        },
        "non_verifiable_source": nv["source"],
        "attribution": "Contains data from Cellosaurus (CC BY 4.0, https://www.cellosaurus.org/), "
                       "changes made. ICLAC classification from the Register v14, cited above.",
    }
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"meta": meta, "cell_lines": entries}, ensure_ascii=False, indent=1) + "\n",
                   encoding="utf-8")
    print(json.dumps({"entries": len(entries), "by_tier": dict(tiers), "bytes": out.stat().st_size,
                      "missing_iclac_acs": missing_acs,
                      "statuses_seen_top": dict(status_counter.most_common(8))}, indent=1))


if __name__ == "__main__":
    main()
