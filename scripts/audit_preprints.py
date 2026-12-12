#!/usr/bin/env python3
"""CellLedger backend: scan preprints for misidentified / cross-contaminated cell lines.

Sub-commands
  fetch   Europe PMC -> data/raw/methods_cache.jsonl   (network; resumable; Methods text only)
  scan    cache + data/cell_lines_db.json -> public/reports.json + data/validation_sample_50.csv  (offline)
  lookup  --doi 10.x/y | --pmid 123   audit one paper (network), JSON on stdout
  pdf     FILE.pdf                    audit one uploaded PDF, JSON on stdout

Only the Methods section is scanned (CLAUDE.md section 4). Everything is deterministic:
no model is called to decide a flag.
"""
import argparse
import collections
import csv
import datetime
import hashlib
import json
import random
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = ROOT / "data" / "cell_lines_db.json"
CACHE_PATH = ROOT / "data" / "raw" / "methods_cache.jsonl"
REPORTS_PATH = ROOT / "public" / "reports.json"
SAMPLE_PATH = ROOT / "data" / "validation_sample_50.csv"
EPMC = "https://www.ebi.ac.uk/europepmc/webservices/rest"
UA = "CellLedger-hackathon/0.1 (open research tool)"  # generic on purpose, no personal contact
SCHEMA_VERSION = 1
OPENALEX_LABEL = "citation attention, not confirmed reuse"

SEVERITY_ORDER = ["none", "info", "low", "medium", "high", "critical"]

# ----------------------------------------------------------------------------- HTTP
class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status, self.message = status, message


def http_get(url, params=None, retries=3, timeout=40, as_json=False):
    if params:
        url += "?" + urllib.parse.urlencode(params)
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                body = r.read()
            return json.loads(body) if as_json else body
        except urllib.error.HTTPError as e:
            if e.code in (404, 400):
                raise ApiError(e.code, f"{e.code} from {urllib.parse.urlsplit(url).netloc}")
            if e.code == 500 and "fullTextXML" in url:  # Europe PMC answers 500 for some texts; do not hammer
                raise ApiError(502, "Europe PMC full text unavailable (500)")
            last = e
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            last = e
        time.sleep(1.5 * (i + 1))
    raise ApiError(502, f"upstream unreachable: {last}")


# ----------------------------------------------------------------------------- database + matcher
def norm_key(s):
    return re.sub(r"[\s\-_]", "", s).lower()


CELL_CONTEXT = re.compile(r"\b(cells?|cell lines?|ATCC|cultured)\b", re.I)
# Sentence criticises / discusses the line instead of using it.
CRITICISM = re.compile(
    r"misidentif|cross[- ]?contaminat|\bICLAC\b|HeLa (derivative|contaminat)|known to be|"
    r"problematic|\bavoid|not (been )?used|were not used|was not used|excluded|"
    r"(?:is|are|was|were) (?:a |an )?(?:contaminated|misidentified)|replaced",
    re.I)
CLEAN_CONTAM = re.compile(r"(free (of|from)|no|without|negative for|absence of)\s+(cross[- ]?)?contaminat", re.I)

STR_CLAIM = re.compile(
    r"\bSTR\b|short[- ]tandem[- ]repeats?|microsatellite (?:profil|analysis|typing|genotyp)|"
    r"authenticat|cell line verification|DNA fingerprint|genotyp(?:ed|ing) .{0,30}cell", re.I)
STR_NEGATIVE = re.compile(
    r"\b(not|never|without|no)\b[^.]{0,40}(authenticat|STR|profil|tested|verified)|"
    r"(authenticat\w*|STR|profil\w*)[^.]{0,30}\b(was|were|has|have|is|are)\s+not\b|"
    r"(lack of|absence of)\s+(authenticat|STR)", re.I)
STR_GENERIC = re.compile(r"\ball\b|\bcell lines\b|\bwere authenticated\b|\bhave been authenticated\b", re.I)
WORD = re.compile(r"[^\s,;:()\[\]{}\"“”<>=|]+")


class Matcher:
    def __init__(self, db):
        self.entries = {e["ac"]: e for e in db["cell_lines"]}
        self.index = collections.defaultdict(list)  # norm key -> [(ac, alias, strict)]
        self.max_words = 1
        for e in db["cell_lines"]:
            strict_set = set(e["strict_aliases"])
            for alias in e["aliases"]:
                compact = alias.replace(" ", "")
                # DB rule: <4 chars. Extra rule added here: 4-letter alphabetic names (e.g. WISH) are also strict,
                # because the brief lists WISH as a short name although it has 4 characters.
                strict = alias in strict_set or (len(compact) == 4 and compact.isalpha())
                k = norm_key(alias)
                if len(k) < 2:
                    continue
                self.index[k].append((e["ac"], alias, strict))
                self.max_words = max(self.max_words, len(alias.split()))
        self.max_words = min(self.max_words, 4)

    def find(self, sentence):
        """Yield dict(ac, alias, start, end, span, strict, ok) for each distinct line found in a sentence."""
        toks = []
        for m in WORD.finditer(sentence):
            s, e = m.start(), m.end()
            t = sentence[s:e]
            while t and t[-1] in ".'’”\"*":
                t, e = t[:-1], e - 1
            if t.endswith(("'s", "’s")):
                t, e = t[:-2], e - 2
            t2 = t.lstrip("'’“\"")
            s += len(t) - len(t2)
            if t2:
                toks.append((s, e, t2))
        seen, out = set(), []
        for i in range(len(toks)):
            for n in range(self.max_words, 0, -1):
                if i + n > len(toks):
                    continue
                s, e = toks[i][0], toks[i + n - 1][1]
                span = sentence[s:e]
                hits = self.index.get(norm_key(span))
                if not hits:
                    continue
                for ac, alias, strict in hits:
                    if ac in seen:
                        continue
                    ok = True
                    if strict:
                        ctx = sentence[max(0, s - 80): e + 80]
                        ok = (span == alias) and bool(CELL_CONTEXT.search(ctx)) \
                            and bool(re.search(r"[A-Za-z0-9]", span))
                    if ok and len(norm_key(span)) >= 2:
                        seen.add(ac)
                        out.append({"ac": ac, "alias": alias, "start": s, "end": e, "span": span, "strict": strict})
        return out


def load_db(path=DB_PATH):
    if not Path(path).exists():
        sys.exit(f"{path} missing. Run scripts/build_cell_lines_db.py first.")
    return json.loads(Path(path).read_text(encoding="utf-8"))


# ----------------------------------------------------------------------------- text extraction
SENT_SPLIT = re.compile(r"(?<=[.!?])\s+(?=[A-Z(\[])")
METHOD_TITLE = re.compile(r"\b(methods?|materials|experimental (procedures?|methods?|section|design)|"
                          r"star methods|online methods)\b", re.I)


def ws(text):
    return re.sub(r"\s+", " ", text or "").strip()


def is_methods_sec(sec):
    t = sec.find("title")
    title = ws("".join(t.itertext())) if t is not None else ""
    st = (sec.get("sec-type") or "").lower()
    if "result" in title.lower():
        return False, title
    return bool(re.search(r"method|experimental|materials", st) or METHOD_TITLE.search(title)), title


def collect_blocks(el, path, out):
    for ch in el:
        tag = ch.tag
        if tag == "title":
            continue
        if tag == "sec":
            t = ch.find("title")
            collect_blocks(ch, path + [ws("".join(t.itertext())) if t is not None else ""], out)
        elif tag == "table-wrap":
            for tr in ch.iter("tr"):
                cells = [ws("".join(c.itertext())) for c in tr if c.tag in ("td", "th")]
                row = " | ".join(c for c in cells if c)
                if row:
                    out.append({"section": " > ".join(p for p in path if p), "text": row, "kind": "table"})
        elif tag in ("fig", "ref-list", "supplementary-material", "graphic"):
            continue
        else:
            txt = ws("".join(ch.itertext()))
            if txt:
                out.append({"section": " > ".join(p for p in path if p), "text": txt, "kind": "p"})


def extract_methods(root):
    """Return (blocks, status). status: ok | no_body | no_methods_section."""
    body = root.find(".//body")
    if body is None:
        return [], "no_body"
    blocks = []

    def walk(sec_parent):
        for sec in sec_parent.findall("sec"):
            ok, title = is_methods_sec(sec)
            if ok:
                collect_blocks(sec, [title], blocks)
            else:
                walk(sec)
    walk(body)
    return blocks, ("ok" if blocks else "no_methods_section")


def body_text_blocks(root):
    body = root.find(".//body")
    if body is None:
        return []
    out = []
    for p in body.iter("p"):
        t = ws("".join(p.itertext()))
        if t:
            out.append(t)
    return out


def split_sentences(text):
    parts = SENT_SPLIT.split(text)
    return [p for p in parts if p.strip()]


# ----------------------------------------------------------------------------- analysis
def tier_base(tier):
    return {"CRITICAL_NO_STOCK": "high", "ACTIONABLE_REPLACEMENT": "medium",
            "CELLOSAURUS_CONTAMINATED": "low"}[tier]


def analyse_blocks(blocks, matcher):
    """blocks: [{'section','text','kind'}] from the Methods section only."""
    sentences = []  # (block_idx, sent_idx, text, section)
    for bi, b in enumerate(blocks):
        for si, s in enumerate(split_sentences(b["text"]) if b["kind"] == "p" else [b["text"]]):
            sentences.append((bi, si, s, b["section"]))
    # STR claims (positive only)
    claims = []
    for k, (bi, si, s, sec) in enumerate(sentences):
        if STR_CLAIM.search(s) and not STR_NEGATIVE.search(s):
            claims.append(k)
    findings = {}
    for k, (bi, si, s, sec) in enumerate(sentences):
        for h in matcher.find(s):
            e = matcher.entries[h["ac"]]
            f = findings.setdefault(h["ac"], {"ac": h["ac"], "evidence": [], "mentions": 0, "_k": []})
            f["mentions"] += 1
            f["_k"].append(k)
            critic = bool(CRITICISM.search(s)) and not CLEAN_CONTAM.search(s)
            if len(f["evidence"]) < 3:
                f["evidence"].append({"sentence": s[:700], "match": [h["start"], h["end"]],
                                      "matched_text": h["span"], "alias": h["alias"], "section": sec,
                                      "criticism_context": critic})
    out = []
    for ac, f in findings.items():
        e = matcher.entries[ac]
        used = [ev for ev in f["evidence"] if not ev["criticism_context"]]
        all_critic = not used
        # ambiguity is judged on the alias actually found in the paper (HL-7702 is unambiguous, L-02 is not)
        ambiguous = any(ev["alias"] in e["shared_aliases"] or (ev["alias"] == e["name"] and e["homonym"])
                        for ev in f["evidence"])
        flags = []
        sev = tier_base(e["tier"])
        str_claim = None
        if all_critic:
            sev, flags = "info", ["FALSE_POSITIVE_AVOIDED"]
        else:
            if ambiguous:
                flags.append("HOMONYM_VERIFY_ID")  # keeps its severity but cannot reach "critical"
            if e["tier"] == "CRITICAL_NO_STOCK" and claims:
                local = [c for c in claims if any(abs(c - k) <= 2 for k in f["_k"])]
                chosen = local[:1] or [c for c in claims if STR_GENERIC.search(sentences[c][2])][:1]
                if chosen:
                    c = chosen[0]
                    str_claim = {"sentence": sentences[c][2][:700], "scope": "local" if local else "paper_wide"}
                    flags.append("IMPOSSIBLE_STR_CLAIM")
                    sev = "critical" if (local and not ambiguous) else "high"
            if e["tier"] == "CRITICAL_NO_STOCK":
                flags.append("CRITICAL_NO_STOCK")
            elif e["tier"] == "ACTIONABLE_REPLACEMENT":
                flags.append("ACTIONABLE_REPLACEMENT")
            else:
                flags.append("CELLOSAURUS_CONTAMINATED")
        out.append({
            "cell_line": e["name"], "ac": ac, "tier": e["tier"], "iclac_id": e["iclac_id"],
            "severity": sev, "flags": flags, "needs_verification": ambiguous,
            "mentions": f["mentions"], "evidence": f["evidence"], "str_claim": str_claim,
            "cellosaurus_status": e["cellosaurus_status"], "via_parent_line": e["via_parent_line"],
            "cellosaurus_evidence": e["cellosaurus_evidence"], "evidence_pubmed": e["evidence_pubmed"],
            "authentic_stock": e["authentic_stock"],
            "catalogue": [c for c in e["catalogue"] if not c["discontinued"]][:6],
            "shared_with": sorted({a for al, v in e["shared_aliases"].items() for a in v})[:3] if ambiguous else [],
        })
    out.sort(key=lambda x: -SEVERITY_ORDER.index(x["severity"]))
    return out, {"sentences": len(sentences), "str_claims": len(claims)}


def whole_text_hits(blocks, matcher):
    hits = {}
    for t in blocks:
        for s in split_sentences(t):
            for h in matcher.find(s):
                hits[h["ac"]] = h["alias"]
    return hits


def max_sev(findings):
    return max((f["severity"] for f in findings), key=SEVERITY_ORDER.index, default="none")


# ----------------------------------------------------------------------------- OpenAlex
def openalex_attention(doi):
    if not doi:
        return {"cited_by_count": None, "label": OPENALEX_LABEL, "status": "no_doi"}
    try:
        d = http_get("https://api.openalex.org/works/https://doi.org/" + urllib.parse.quote(doi, safe="/"),
                     {"select": "id,cited_by_count"}, as_json=True)
        return {"cited_by_count": d.get("cited_by_count"), "label": OPENALEX_LABEL, "status": "ok",
                "source": "OpenAlex", "openalex_id": d.get("id")}
    except ApiError as e:
        return {"cited_by_count": None, "label": OPENALEX_LABEL, "status": f"unavailable ({e.status})"}


# ----------------------------------------------------------------------------- fetch
def epmc_search(query, limit, page=100):
    cursor, got = "*", []
    while len(got) < limit:
        d = http_get(EPMC + "/search", {"query": query, "format": "json", "pageSize": page,
                                        "resultType": "core", "cursorMark": cursor}, as_json=True)
        res = d.get("resultList", {}).get("result", [])
        got += res
        nxt = d.get("nextCursorMark")
        if not res or not nxt or nxt == cursor:
            break
        cursor = nxt
    return got[:limit]


def rec_meta(r, selection):
    return {"id": r.get("id"), "source": r.get("source"), "doi": r.get("doi"), "pmid": r.get("pmid"),
            "title": ws(r.get("title", "")), "date": r.get("firstPublicationDate"),
            "server": (r.get("bookOrReportDetails") or {}).get("publisher") or r.get("journalTitle"),
            "license": r.get("license"), "selection": selection}


def fetch_one(meta, matcher):
    try:
        xml = http_get(f"{EPMC}/{meta['id']}/fullTextXML", retries=2, timeout=60)
        root = ET.fromstring(xml)
    except ApiError as e:
        return {**meta, "status": f"fulltext_unavailable_{e.status}", "blocks": [], "whole_text_hits": {}}
    except ET.ParseError:
        return {**meta, "status": "xml_parse_error", "blocks": [], "whole_text_hits": {}}
    blocks, status = extract_methods(root)
    return {**meta, "status": status, "blocks": blocks,
            "whole_text_hits": whole_text_hits(body_text_blocks(root), matcher)}


def cmd_fetch(a):
    db = load_db()
    matcher = Matcher(db)
    CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    done = set()
    if CACHE_PATH.exists():
        for line in CACHE_PATH.open(encoding="utf-8"):
            done.add(json.loads(line)["id"])
    base = 'SRC:PPR AND OPEN_ACCESS:Y AND HAS_FT:Y AND (PUBLISHER:"bioRxiv" OR PUBLISHER:"medRxiv")'
    wet = '("cell line" OR "cell lines" OR "cultured cells" OR "cell culture")'
    todo = []
    # general stratified sample: N per month over 2025-01 .. today, restricted to papers mentioning cell culture
    d0, today = datetime.date(2025, 1, 1), datetime.date.today()
    months = []
    y, m = d0.year, d0.month
    while (y, m) <= (today.year, today.month):
        months.append((y, m))
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    for (y, m) in months:
        first = datetime.date(y, m, 1)
        last = (datetime.date(y + (m == 12), (m % 12) + 1, 1) - datetime.timedelta(days=1))
        last = min(last, today)
        q = f"{base} AND {wet} AND FIRST_PDATE:[{first} TO {last}]"
        for r in epmc_search(q, a.per_month):
            todo.append(rec_meta(r, "general"))
    for name in a.targeted:
        q = f'{base} AND FIRST_PDATE:[2025-01-01 TO {today}] AND "{name}"'
        for r in epmc_search(q, a.per_target):
            todo.append(rec_meta(r, f"targeted:{name}"))
    uniq = {}
    for t in todo:
        if t["id"] not in done and t["id"] not in uniq:
            uniq[t["id"]] = t
    print(f"[fetch] {len(todo)} candidates, {len(uniq)} new, {len(done)} cached", file=sys.stderr)
    n = 0
    with CACHE_PATH.open("a", encoding="utf-8") as out, ThreadPoolExecutor(a.workers) as ex:
        for rec in ex.map(lambda t: fetch_one(t, matcher), list(uniq.values())):
            out.write(json.dumps(rec, ensure_ascii=False) + "\n")
            n += 1
            if n % 20 == 0:
                out.flush()
                print(f"[fetch] {n}/{len(uniq)}", file=sys.stderr)
    print(f"[fetch] done: {n} papers appended to {CACHE_PATH}", file=sys.stderr)


# ----------------------------------------------------------------------------- reports
def slug(rec):
    return re.sub(r"[^A-Za-z0-9_.-]", "_", rec.get("id") or hashlib.sha1((rec.get("doi") or rec.get("title", "")).encode()).hexdigest()[:10])


def build_report(rec, matcher, with_openalex=False):
    findings, stats = analyse_blocks(rec["blocks"], matcher)
    doi = rec.get("doi")
    rep = {
        "id": slug(rec), "europepmc_id": rec.get("id"), "doi": doi, "pmid": rec.get("pmid"),
        "title": rec.get("title"), "server": rec.get("server"), "date": rec.get("date"),
        "url": (f"https://doi.org/{doi}" if doi else None),
        "selection": rec.get("selection"), "methods_status": rec["status"],
        "severity": max_sev(findings), "findings": findings, "stats": stats,
    }
    if with_openalex and findings:
        rep["openalex"] = openalex_attention(doi)
    return rep


def cmd_scan(a):
    db = load_db()
    matcher = Matcher(db)
    if not CACHE_PATH.exists():
        sys.exit("No cache: run `fetch` first.")
    recs = [json.loads(l) for l in CACHE_PATH.open(encoding="utf-8")]
    status = collections.Counter(r["status"] for r in recs)
    reports_all = [build_report(r, matcher) for r in recs]
    if not a.no_openalex:
        for r in reports_all:
            if r["severity"] not in ("none", "info"):
                r["openalex"] = openalex_attention(r["doi"])
    sev_count = collections.Counter(r["severity"] for r in reports_all)
    tier_count = collections.Counter(f["tier"] for r in reports_all for f in r["findings"] if f["severity"] != "info")
    alias_count = collections.Counter(ev["matched_text"] for r in reports_all for f in r["findings"] for ev in f["evidence"][:1])
    general = [r for r in recs if r["selection"] == "general"]
    meta = {
        "schema_version": SCHEMA_VERSION,
        "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "key_phrase": "After the headlines",
        "database": {k: db["meta"][k] for k in ("sources", "counts", "attribution")},
        "scan": {
            "source": "Europe PMC REST, SRC:PPR, bioRxiv + medRxiv, open access with full text, 2025-01 to today",
            "papers_cached": len(recs), "papers_general_sample": len(general),
            "methods_status": dict(status), "severity": dict(sev_count),
            "flagged_by_tier": dict(tier_count),
            "most_matched_names": dict(alias_count.most_common(15)),
        },
        "limitations": [
            "Only the Methods section is scanned; lines named only in Results, figure legends or supplements are missed.",
            "Preprints without a recognisable Methods section or without full-text XML are not scanned.",
            "A match is a name match, not proof that the cells in the lab were the contaminated stock.",
            "IMPOSSIBLE_STR_CLAIM is a contradiction candidate to review: a paper may have used STR profiling "
            "precisely to discover the contamination.",
            "OpenAlex cited_by_count is " + OPENALEX_LABEL + ".",
            "Precision and recall are not yet measured: see data/validation_sample_50.csv (labels pending).",
        ],
    }
    keep = [r for r in reports_all if r["severity"] != "none"]
    keep.sort(key=lambda r: (SEVERITY_ORDER.index(r["severity"]), r["date"] or ""), reverse=True)
    clean = [r for r in reports_all if r["severity"] == "none" and r["methods_status"] == "ok"
             and r["selection"] == "general"][:3]
    meta["demo_candidates"] = pick_demos(keep, clean)
    meta["concept_stats"] = concept_stats(reports_all)
    REPORTS_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORTS_PATH.write_text(json.dumps({"meta": meta, "reports": keep + clean}, ensure_ascii=False, indent=1) + "\n",
                            encoding="utf-8")
    write_sample(recs, reports_all, a.seed)
    print(json.dumps({"reports_written": len(keep) + len(clean), "severity": dict(sev_count),
                      "methods_status": dict(status), "flagged_by_tier": dict(tier_count),
                      "most_matched_names": dict(alias_count.most_common(12)),
                      "demo_candidates": meta["demo_candidates"],
                      "concept_stats": meta["concept_stats"]}, indent=1))


def wilson(k, n, z=1.96):
    if n == 0:
        return [None, None]
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * ((p * (1 - p) / n + z * z / (4 * n * n)) ** 0.5) / d
    return [round(max(0, c - h), 4), round(min(1, c + h), 4)]


def concept_stats(reports):
    """Yield of the detector on the GENERAL sample only (targeted searches would inflate it)."""
    g = [r for r in reports if r["selection"] == "general"]
    ok = [r for r in g if r["methods_status"] == "ok"]
    live = lambda r, pred: any(pred(f) for f in r["findings"] if f["severity"] != "info")
    defs = {
        "any_flagged_line": lambda f: True,
        "table1_line_not_homonym": lambda f: f["tier"] == "CRITICAL_NO_STOCK" and not f["needs_verification"],
        "table1_line_any": lambda f: f["tier"] == "CRITICAL_NO_STOCK",
        "table2_line": lambda f: f["tier"] == "ACTIONABLE_REPLACEMENT",
        "cellosaurus_only_line": lambda f: f["tier"] == "CELLOSAURUS_CONTAMINATED",
        "impossible_str_claim": lambda f: "IMPOSSIBLE_STR_CLAIM" in f["flags"],
    }
    out = {"papers_general_sample": len(g), "papers_with_readable_methods": len(ok),
           "denominator_note": "papers with a readable Methods section", "measures": {}}
    for name, pred in defs.items():
        k = sum(live(r, pred) for r in ok)
        out["measures"][name] = {"papers": k, "papers_scanned_per_detection": round(len(ok) / k, 1) if k else None,
                                 "rate": round(k / len(ok), 4) if ok else None, "wilson95": wilson(k, len(ok))}
    return out


def pick_demos(flagged, clean):
    def first(pred):
        return next((r["id"] for r in flagged if pred(r)), None)
    names = lambda r: {f["cell_line"] for f in r["findings"] if f["severity"] != "info"}
    return {
        "l02_or_smmc7721": first(lambda r: names(r) & {"L-02", "SMMC-7721"}),
        "table2_bt20": first(lambda r: "BT-20" in names(r)),
        "false_positive_avoided": first(lambda r: r["severity"] == "info"),
        "clean_paper": clean[0]["id"] if clean else None,
    }


def write_sample(recs, reports, seed):
    rnd = random.Random(seed)
    by_id = {slug(r): r for r in recs}
    gen = [r for r in reports if r["selection"] == "general" and r["methods_status"] == "ok"]
    A = [r for r in gen if r["severity"] not in ("none", "info")]
    B = [r for r in gen if r["severity"] in ("none", "info") and by_id[r["id"]]["whole_text_hits"]]
    C = [r for r in gen if r["severity"] == "none" and not by_id[r["id"]]["whole_text_hits"]]
    pick = lambda L, n: rnd.sample(L, min(n, len(L)))
    chosen = [("A_flagged", r) for r in pick(A, 25)] + [("B_name_in_text_not_flagged", r) for r in pick(B, 15)]
    chosen += [("C_random_no_hit", r) for r in pick(C, 50 - len(chosen))]
    SAMPLE_PATH.parent.mkdir(parents=True, exist_ok=True)
    with SAMPLE_PATH.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["sample_id", "stratum", "europepmc_id", "doi", "title", "url", "auto_severity", "auto_flags",
                    "auto_cell_lines", "auto_first_sentence", "name_hits_outside_methods",
                    "human_label_uses_problematic_line (yes/no/unsure)", "human_label_str_claim_contradiction (yes/no/na)",
                    "human_notes", "labeller"])
        for i, (st, r) in enumerate(chosen, 1):
            f = [x for x in r["findings"] if x["severity"] != "info"] or r["findings"]
            outside = ", ".join(f"{a}" for a in by_id[r["id"]]["whole_text_hits"].values())
            w.writerow([i, st, r["europepmc_id"], r["doi"], r["title"], r["url"], r["severity"],
                        ";".join(sorted({fl for x in r["findings"] for fl in x["flags"]})),
                        ";".join(x["cell_line"] for x in f),
                        (f[0]["evidence"][0]["sentence"][:300] if f else ""), outside, "", "", "", ""])
    print(f"[scan] validation sample: {len(chosen)} rows (A={min(25, len(A))}, B={min(15, len(B))}) -> {SAMPLE_PATH}",
          file=sys.stderr)


# ----------------------------------------------------------------------------- single paper / PDF
def resolve_record(doi=None, pmid=None):
    if doi:
        doi = doi.strip().lower()
        doi = re.sub(r"^(https?://(dx\.)?doi\.org/|doi:)", "", doi)
        if not re.fullmatch(r"10\.\d{4,9}/\S+", doi):
            raise ApiError(400, "Invalid DOI. Expected something like 10.1101/2025.01.01.123456.")
        q = f'DOI:"{doi}"'
    else:
        pmid = (pmid or "").strip()
        if not re.fullmatch(r"\d{1,9}", pmid):
            raise ApiError(400, "Invalid PMID. Expected digits only.")
        q = f"EXT_ID:{pmid} AND SRC:MED"
    res = epmc_search(q, 5)
    if not res:
        raise ApiError(404, "Paper not found in Europe PMC.")
    # prefer a record with full text
    res.sort(key=lambda r: (r.get("hasFullText", r.get("inEPMC", "N")) != "Y"))
    r = res[0]
    meta = rec_meta(r, "on_demand")
    ft_id = r.get("pmcid") or r.get("id")
    if meta["source"] == "MED" and not r.get("pmcid"):
        raise ApiError(422, "No open full text available for this paper. Upload the PDF instead.")
    meta["id"] = ft_id
    return meta


def cmd_lookup(a):
    try:
        matcher = Matcher(load_db())
        meta = resolve_record(a.doi, a.pmid)
        rec = fetch_one(meta, matcher)
        if rec["status"] != "ok":
            raise ApiError(422, f"Could not read a Methods section ({rec['status']}). Upload the PDF instead.")
        print(json.dumps(build_report(rec, matcher, with_openalex=True), ensure_ascii=False, indent=1))
    except ApiError as e:
        print(json.dumps({"error": e.message, "status": e.status}))
        sys.exit(1)


PDF_START = re.compile(r"^\s*(?:\d+[.)]?\s*)?(materials and methods|methods and materials|methods|"
                       r"experimental procedures|experimental methods|star methods)\s*$", re.I | re.M)
PDF_END = re.compile(r"^\s*(?:\d+[.)]?\s*)?(results|results and discussion|discussion|references|"
                     r"acknowledg(?:e)?ments|conclusions?|data availability)\s*$", re.I | re.M)


def methods_from_text(text):
    starts = list(PDF_START.finditer(text))
    if not starts:
        return []
    s = starts[0].end() if len(starts) == 1 else starts[-1].end()
    m = PDF_END.search(text, s)
    chunk = text[s: m.start() if m else len(text)]
    paras = [ws(p) for p in re.split(r"\n\s*\n", chunk) if ws(p)]
    if len(paras) <= 1:  # pypdf often has no blank lines: re-join lines
        paras = [ws(chunk)]
    return [{"section": "Methods", "text": p, "kind": "p"} for p in paras]


def cmd_pdf(a):
    from pypdf import PdfReader
    from pypdf.errors import PdfReadError
    p = Path(a.file)
    try:
        if not p.is_file() or p.stat().st_size > 30 * 1024 * 1024:
            raise ApiError(400, "PDF missing or larger than 30 MB.")
        with p.open("rb") as fh:
            if fh.read(5) != b"%PDF-":
                raise ApiError(415, "Not a PDF file.")
        reader = PdfReader(str(p))
        if reader.is_encrypted:
            raise ApiError(422, "Encrypted PDF.")
        text = "\n".join((pg.extract_text() or "") for pg in reader.pages[:60])
    except PdfReadError:
        print(json.dumps({"error": "Unreadable PDF.", "status": 422}))
        sys.exit(1)
    except ApiError as e:
        print(json.dumps({"error": e.message, "status": e.status}))
        sys.exit(1)
    blocks = methods_from_text(text)
    rec = {"id": "upload", "doi": None, "pmid": None, "title": p.name, "date": None, "server": "PDF upload",
           "selection": "on_demand", "status": "ok" if blocks else "no_methods_section", "blocks": blocks}
    print(json.dumps(build_report(rec, Matcher(load_db())), ensure_ascii=False, indent=1))


# ----------------------------------------------------------------------------- CLI
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch")
    f.add_argument("--per-month", type=int, default=120)
    f.add_argument("--per-target", type=int, default=40)
    f.add_argument("--targeted", nargs="*", default=["L-02", "HL-7702", "SMMC-7721", "BT-20", "HEp-2", "Chang liver",
                                                       "MDA-MB-435", "HBL-100", "INT 407"])
    f.add_argument("--workers", type=int, default=8)
    f.set_defaults(fn=cmd_fetch)
    s = sub.add_parser("scan")
    s.add_argument("--no-openalex", action="store_true")
    s.add_argument("--seed", type=int, default=2026)
    s.set_defaults(fn=cmd_scan)
    l = sub.add_parser("lookup")
    g = l.add_mutually_exclusive_group(required=True)
    g.add_argument("--doi")
    g.add_argument("--pmid")
    l.set_defaults(fn=cmd_lookup)
    p = sub.add_parser("pdf")
    p.add_argument("file")
    p.set_defaults(fn=cmd_pdf)
    a = ap.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
