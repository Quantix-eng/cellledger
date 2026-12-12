"""Build the static, sharded Cellosaurus index used by the cell line check for lines that are NOT in
data/cell_lines_db.json (i.e. not flagged as contaminated or misidentified).

Input (gitignored): cellosaurus.obo.txt (Cellosaurus v57.0, CC BY 4.0), the ICLAC v14 xlsx (Table 3 only:
lines withdrawn from the register after review) and data/cell_lines_db.json (to skip flagged lines).
Output (committed, served as static files by Vercel; nothing runs on request):
  public/cellosaurus/meta.json        versions, bank link templates, shard map, counts
  public/cellosaurus/k/<prefix>.json  [key, accession, label, kind n|s|c, 1 if a weaker warning]
  public/cellosaurus/e/<xx>.json      one record per accession, xx = last two characters of the AC

What a record can say, and what it cannot: Cellosaurus carries no "Problematic cell line" comment for
these lines (or only a weaker one, kept in `warn`). That is the absence of a known problem, not proof
of identity. The OBO has no STR profiles: the UI links to the Cellosaurus entry and to CLASTR.

  python scripts/build_cellosaurus_index.py [--obo PATH] [--iclac PATH] [--out DIR]
"""
import argparse
import collections
import datetime
import json
import re
import shutil
import sys
import unicodedata
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_cell_lines_db import clean_name, iter_terms, load_iclac, problematic  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SCHEMA_VERSION = 2  # 2: warning flag on each key row
MAX_KEYS_PER_SHARD = 3000
MAX_SYNONYMS_IN_RECORD = 8

# Public cell banks and biorepositories, with the link templates of cellosaurus_xrefs.txt v57.0
# (https://ftp.expasy.org/databases/cellosaurus/cellosaurus_xrefs.txt, read 2026-12-12).
# JCRB: Cellosaurus uses host cellbank.nibiohn.go.jp//; the nibn host below was fetched and works.
# None = the bank has no per-item web page: the number is shown without a link.
BANKS = {
    "ATCC": ("ATCC", "American Type Culture Collection", "https://www.atcc.org/products/%s"),
    "DSMZ": ("DSMZ", "Deutsche Sammlung von Mikroorganismen und Zellkulturen",
             "https://www.dsmz.de/collection/catalogue/details/culture/%s"),
    "ECACC": ("ECACC", "European Collection of Authenticated Cell Cultures",
              "https://www.culturecollections.org.uk/products/celllines/detail.jsp?refId=%s"),
    "JCRB": ("JCRB", "Japanese Collection of Research Bioresources Cell Bank",
             "https://cellbank.nibn.go.jp/~cellbank/en/search_res_det.cgi?RNO=%s"),
    "RCB": ("RIKEN", "RIKEN BioResource Research Center Cell Bank",
            "https://cellbank.brc.riken.jp/cell_bank/CellInfo/?cellNo=%s&lang=En"),
    "CLS": ("CLS", "Cell Lines Service (Cytion)", "https://www.cytion.com/%s"),
    "KCLB": ("KCLB", "Korean Cell Line Bank", "https://cellbank.snu.ac.kr/cellline/search?sc=y&q=%s"),
    "BCRC": ("BCRC", "Bioresource Collection and Research Center (Taiwan)",
             "https://catalog.bcrc.firdi.org.tw/BcrcContent?bid=%s"),
    "BCRJ": ("BCRJ", "Banco de Células do Rio de Janeiro", "https://bcrj.org.br/pesquisa/?search=%s"),
    "CBA": ("CBA", "CellBank Australia", "https://www.cellbankaustralia.com/%s"),
    "ICLC": ("ICLC", "Interlab Cell Line Collection", "http://www.iclc.it/details/det_list.php?line_id=%s"),
    "Coriell": ("Coriell", "Coriell Institute Biorepositories",
                "https://catalog.coriell.org/0/Sections/Search/Sample_Detail.aspx?Ref=%s&Product=CC"),
    "EBiSC": ("EBiSC", "European Bank for induced pluripotent Stem Cells", "https://cells.ebisc.org/%s"),
    "WiCell": ("WiCell", "WiCell Research Institute",
               "https://www.wicell.org/home/stem-cells/catalog-of-stem-cell-lines/%s.cmsx?closable=true"),
    "DSHB": ("DSHB", "Developmental Studies Hybridoma Bank", "https://dshb.biology.uiowa.edu/%s"),
    "BEI_Resources": ("BEI Resources", "BEI Resources", "https://www.beiresources.org/Catalog/cellBanks/%s.aspx"),
    "NHCDR": ("NHCDR", "NINDS Human Cell and Data Repository", "https://stemcells.nindsgenetics.org?line=%s"),
    "CCLV": ("CCLV", "Collection of Cell Lines in Veterinary Medicine", None),
    "CCTCC": ("CCTCC", "China Center for Type Culture Collection", None),
    "KCB": ("KCB", "Kunming Cell Bank", None),
    "IBRC": ("IBRC", "Iranian Biological Research Center", None),
    "NCBI_Iran": ("NCBI Iran", "National Cell Bank of Iran", None),
    "IZSLER": ("IZSLER", "Istituto Zooprofilattico Sperimentale della Lombardia e dell'Emilia Romagna", None),
    "NCI-DCTD": ("NCI-DCTD", "NCI Developmental Therapeutics Program", None),
}

CATEGORY = {
    "Cancer_cell_line": "Cancer cell line", "Transformed_cell_line": "Transformed cell line",
    "Finite_cell_line": "Finite cell line", "Hybridoma": "Hybridoma",
    "Induced_pluripotent_stem_cell": "Induced pluripotent stem cell", "Embryonic_stem_cell": "Embryonic stem cell",
    "Spontaneously_immortalized_cell_line": "Spontaneously immortalized cell line",
    "Telomerase_immortalized_cell_line": "Telomerase immortalized cell line", "Hybrid_cell_line": "Hybrid cell line",
    "Factor-dependent_cell_line": "Factor-dependent cell line",
    "Conditionally_immortalized_cell_line": "Conditionally immortalized cell line",
    "Somatic_stem_cell": "Somatic stem cell", "Stromal_cell_line": "Stromal cell line",
    "Undefined_cell_line_type": "Undefined cell line type",
}
SEX = {"Male": "Male", "Female": "Female", "Mixed_sex": "Mixed", "Sex_ambiguous": "Ambiguous",
       "Sex_unspecified": "Unspecified"}


def norm_key(s):
    """Same as normKey in lib/cell-search.ts: NFKC, lower case, separators removed."""
    return re.sub(r"[\s\-_./(),:;'’\"]+", "", unicodedata.normalize("NFKC", s).lower())


def shard_file(prefix):
    """File-system-safe shard name; lib/cell-search.ts uses the same rule."""
    return re.sub(r"[^a-z0-9]", "_", prefix)


def record(t, parents):
    xr = t["xref"]
    species = [m.group(1) for x in xr if (m := re.match(r"NCBI_TaxID:\d+ ! (.*)", x))]
    disease = list(dict.fromkeys(m.group(1) for x in xr if (m := re.match(r"(?:NCIt|ORDO):\S+ ! (.*)", x))))[:2]
    disc = set()
    site = None
    for c in t["comments"]:
        for m in re.finditer(r"Discontinued: ([A-Za-z_\-]+); ([^;]+); true", c):
            disc.add((m.group(1), m.group(2).strip()))
        m = re.search(r"Derived from site: [^;]+; ([^;.]+)", c)
        if m and not site:
            site = m.group(1).strip()
    cat = []
    for x in xr:
        pre, _, val = x.partition(":")
        if pre in BANKS and val.strip():
            cat.append([pre, val.strip(), 1 if (pre, val.strip()) in disc else 0])
    rec = {
        "n": clean_name(t["name"]),
        "s": [s for s in dict.fromkeys(t["syn"]) if s != t["name"]][:MAX_SYNONYMS_IN_RECORD],
        "sp": species,
        "sx": next((SEX[s] for s in t["subset"] if s in SEX), None),
        "c": next((CATEGORY[s] for s in t["subset"] if s in CATEGORY), None),
        "d": disease,
        "site": site,
        "cat": cat,
    }
    if t.get("parent"):
        rec["p"] = t["parent"]
    p = problematic(t)
    if p:  # a weaker Cellosaurus warning (the strong ones are in cell_lines_db.json)
        status, evidence, pm, _ = p
        rec["warn"] = {"status": status, "evidence": evidence, "pubmed": pm}
    return {k: v for k, v in rec.items() if v not in (None, [], "")}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--obo", default=str(ROOT / "cellosaurus.obo.txt"))
    ap.add_argument("--iclac", default=str(ROOT / "Cross-Contaminations_v14_distribution.xlsx"))
    ap.add_argument("--db", default=str(ROOT / "data" / "cell_lines_db.json"))
    ap.add_argument("--out", default=str(ROOT / "public" / "cellosaurus"))
    a = ap.parse_args()

    flagged = {e["ac"] for e in json.loads(Path(a.db).read_text(encoding="utf-8"))["cell_lines"]}
    withdrawn = {ac: r["iclac_id"] for r in load_iclac(a.iclac)["table3"] for ac in r["acs"]}

    version = date = None
    with open(a.obo, encoding="utf-8") as fh:
        for line in fh:
            if line.startswith("data-version:"):
                version = line.split(":", 1)[1].strip()
            elif line.startswith("date:"):
                date = line.split(":", 1)[1].strip()
            elif line.startswith("[Term]"):
                break

    names, entries, keys = {}, {}, []
    n_terms = 0
    banked = 0
    warned = collections.Counter()
    for t in iter_terms(a.obo):
        n_terms += 1
        ac = t["id"]
        names[ac] = clean_name(t["name"])
        if ac in flagged:
            continue
        rec = record(t, names)
        if ac in withdrawn:
            rec["iw"] = withdrawn[ac]
        if any(not c[2] for c in rec.get("cat", [])):
            banked += 1
        if "warn" in rec:
            warned[rec["warn"]["status"]] += 1
        entries[ac] = rec
        seen = set()
        for kind, text, label in (
            [("n", rec["n"], rec["n"])]
            + [("s", s, s) for s in dict.fromkeys(t["syn"])]
            + [("c", c[1], f"{BANKS[c[0]][0]} {c[1]}") for c in rec.get("cat", [])]
        ):
            k = norm_key(text)
            if len(k) < 2 or k in seen:
                continue
            seen.add(k)
            keys.append((k, ac, label, kind, 1 if "warn" in rec else 0))

    # Parent names, so a derived line can say what it comes from (and the UI can warn if it is flagged).
    for rec in entries.values():
        if "p" in rec:
            rec["p"] = [rec["p"], names.get(rec["p"], rec["p"])]

    # Shards: 2-character prefixes, split to 3, 4... characters while a shard is too large.
    split = set()

    def shard_keys(items, depth):
        groups = collections.defaultdict(list)
        for it in items:
            groups[it[0][:depth]].append(it)
        out = {}
        for p, g in groups.items():
            longer = [it for it in g if len(it[0]) > depth]
            if len(g) > MAX_KEYS_PER_SHARD and depth < 32 and longer:
                split.add(p)
                out[p] = [it for it in g if len(it[0]) <= depth]  # keys exactly as long as the prefix
                out.update(shard_keys(longer, depth + 1))
            else:
                out[p] = g
        return out

    shards = shard_keys(keys, 2)

    out = Path(a.out)
    if out.exists():
        shutil.rmtree(out)
    (out / "k").mkdir(parents=True)
    (out / "e").mkdir(parents=True)
    files = collections.defaultdict(list)
    for p, g in shards.items():
        files[shard_file(p)].extend(g)
    for f, g in files.items():
        g.sort()
        (out / "k" / f"{f}.json").write_text(
            json.dumps([list(row) for row in g], ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8")
    by_suffix = collections.defaultdict(dict)
    for ac, rec in entries.items():
        by_suffix[ac[-2:].lower()][ac] = rec
    for sfx, recs in by_suffix.items():
        (out / "e" / f"{shard_file(sfx)}.json").write_text(
            json.dumps(recs, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    meta = {
        "schema_version": SCHEMA_VERSION,
        "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "source": {"name": "Cellosaurus", "version": version, "date": date, "license": "CC BY 4.0",
                   "url": "https://www.cellosaurus.org/",
                   "note": "Extract with changes: lines not flagged as contaminated or misidentified, re-structured."},
        "bank_links_source": "https://ftp.expasy.org/databases/cellosaurus/cellosaurus_xrefs.txt (v57.0)",
        "banks": {k: {"label": v[0], "name": v[1], "url": v[2]} for k, v in BANKS.items()},
        "shard_prefix_length": 2,
        "split_prefixes": sorted(split),
        "counts": {"terms_in_obo": n_terms, "entries": len(entries), "flagged_skipped": len(flagged),
                   "with_active_bank_catalogue": banked, "keys": len(keys), "key_files": len(files),
                   "entry_files": len(by_suffix), "weaker_warnings": dict(warned.most_common()),
                   "iclac_withdrawn": len([ac for ac in withdrawn if ac in entries])},
        "attribution": "Contains data from Cellosaurus (CC BY 4.0, https://www.cellosaurus.org/), changes made.",
    }
    (out / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    size = sum(p.stat().st_size for p in out.rglob("*.json"))
    big = max((p.stat().st_size, p.name) for p in (out / "k").glob("*.json"))
    print(json.dumps({**meta["counts"], "bytes_total": size, "largest_key_file": big,
                      "split_prefixes": len(split)}, indent=1))


if __name__ == "__main__":
    main()
