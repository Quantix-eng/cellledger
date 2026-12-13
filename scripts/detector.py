"""CellLedger detection engine (v2).

Finds uses of problematic cell lines in Methods text. Deterministic rules only, every decision is explained:
each candidate name match is either ACCEPTED with an evidence type and a confidence, or REJECTED with a reason.

Pipeline for one sentence
  1. Normalise text (NFKC, all dash variants -> '-').
  2. Candidate spans: longest n-gram (1-5 tokens) whose separator-free lowercase key is a known alias.
  3. Alias gate: 'off' aliases never match; 'strict' aliases need the exact spelling and case.
  4. Rejection rules: name continues (HEK 293T, CHO K1), reagent context (horse serum, McCoy's medium),
     construct (YAP*), abbreviation defined in the paper (overexpression (OE)), species contradiction
     (murine KP1 vs a human line), RRID pointing to another line.
  5. Entity evidence, required: RRID, a source (ATCC, cell bank, purchased from...), a cell noun right after
     (X cells, X cell line), a cell-line list, or a key-resources table row.
  6. Homonyms: several database lines share the span -> one finding with candidates; alias also used by a
     line outside the database -> HOMONYM_VERIFY_ID unless an RRID settles it.
See docs/INCIDENT_01_FAUX_POSITIFS.md for why each rule exists.
"""
import collections
import re
import unicodedata

ENGINE_VERSION = "2.0"
SEVERITY_ORDER = ["none", "info", "low", "medium", "high", "critical"]

DASHES = dict.fromkeys(map(ord, "‐‑‒–—−﹣－­"), "-")


def norm_text(s):
    return unicodedata.normalize("NFKC", s or "").translate(DASHES).replace(" ", " ")


def norm_key(s):
    return re.sub(r"[\s\-_]", "", s).lower()


WORD = re.compile(r"[^\s,;:()\[\]{}\"“”<>=|]+")
BANK_WORDS = {"ATCC", "DSMZ", "ECACC", "JCRB", "RIKEN", "KCB", "CCL", "CRL", "HTB", "ACC", "RCB", "BNCC", "CCTCC", "NCI"}

# --- rejection rules
CONTINUATION = re.compile(r"^(?:\s?-?\s?\d|-[A-Za-z0-9])")
CONSTRUCT = re.compile(r"^\*")
NEG_RIGHT = re.compile(
    r"^\s*(?:[’']s\b|\)?\s*(?:serum|sera|medium|media|supplement|buffer|kit|reagent|antibod\w*|anti\b|mAb|pAb|"
    r"clone|counter|nm\b|flow ?cell|primer|plasmid|vector|promoter|gene|protein|mutant|mutation|knock\w*|"
    r"strain|electrocompetent|competent|siRNA|shRNA|sgRNA|inhibitor|agonist|antagonist|receptor|domain|"
    r"peptide|software|package|algorithm|score|index|phase|stage|region|cohort|patients?|sequencer|"
    r"instrument|system|chip|beads?|tag|motif|probe|staining|stain\b|dye|"
    r"cells? (?:counter|sorter|analy[sz]er|viability|imag\w*|count\w*))\b)", re.I)
NEG_LEFT = re.compile(r"(?:anti-|anti |E\. ?coli |strain |clone |Fig\.? ?|Figure |Table |ref\. ?)$", re.I)
SPECIES_WORDS = {
    r"\b(mouse|murine|mice)\b": ("Mus musculus",),
    r"\brats?\b": ("Rattus",),
    r"\bhamsters?\b": ("Cricetulus", "Mesocricetus", "hamster"),
    r"\b(canine|dogs?)\b": ("Canis",),
    r"\bbovine\b": ("Bos ",),
    r"\b(porcine|pigs?)\b": ("Sus scrofa",),
    r"\bchicken\b": ("Gallus",),
    r"\b(zebrafish|drosophila|yeast|bacteria\w*|E\. ?coli)\b": (),
}
SOURCE_AFTER = re.compile(
    r"\b(ATCC|DSMZ|ECACC|JCRB|RIKEN|RCB ?\d|KCB|CRL[- ]?\d|HTB[- ]?\d|CCL[- ]?\d|ACC ?\d|BNCC|CCTCC|Procell|"
    r"Pricella|iCell|Cobioer|Cell ?Bank|Cell Resource Cent|Type Culture Collection|Chinese Academy|"
    r"Shanghai Institutes?|purchased|obtained|provided by|gift from|kindly)\b", re.I)
STRICT_SOURCE_AFTER = re.compile(
    r"^\s*(?:cells?\s*)?(?:\((?=[^)]{0,80}\b(?:ATCC|DSMZ|ECACC|JCRB|RIKEN|RCB|KCB|CRL|HTB|CCL|ACC|BNCC|CCTCC|"
    r"Procell|Pricella|iCell|Cobioer|Cell ?Bank|Type Culture|Chinese Academy|purchased|obtained|provided|gift)\b)"
    r"|(?:were |was )?(?:purchased|obtained|provided|acquired) (?:from|by)\b)", re.I)
STRICT_CELL_AFTER = re.compile(r"^\s*(?:\([^)]{0,60}\)\s*)?(?:[a-z][a-z\-]+\s){0,3}(cells?|cell[- ]lines?)\b")
LIST_OUTRO = re.compile(r"^[^.;]{0,80}?\)?\s*(cell[- ]lines?)\b", re.I)
CULTURE_CTX = re.compile(
    r"cultur|maintain|\bgrown\b|\bgrow\b|passag|DMEM|RPMI|\bMEM\b|F-?12\b|FBS|fetal (?:bovine|calf) serum|"
    r"seeded|plated|transfect|purchased|obtained|ATCC|cell bank|incubat|subcultur|cell lines?\b", re.I)
LETTER_DIGIT = re.compile(r"[A-Za-z]{1,2}\d")
# Short names that are, in Methods text, almost always lab vocabulary. Curated from the tuning set
# (docs/INCIDENT_01_FAUX_POSITIFS.md): over-fitting risk, checked on the held-out sample.
STRICT_STOP = {"MS", "OE", "KO", "WT", "YAP", "TAZ", "DAPT", "SC", "SN", "SP", "FL", "HT", "CO", "CT", "TF", "TFs",
               "IF", "WB", "IP", "PI", "DC", "NK", "EV", "RT", "GC", "LC", "PC", "OD", "CM", "DM", "FC", "AGF", "EB3",
               "CCL3", "MIX", "LIGHT", "ROCK", "Rock"}
CELL_NOUN_AFTER = re.compile(
    r"^[\s)]{0,3}(?:\(?[A-Za-z][\w\-/.]*\)?,?\s){0,2}?(cells?|cell[- ]lines?|cultures?|xenografts?|"
    r"organoids?|transfectants?|monolayers?)\b", re.I)
CELL_NOUN_BEFORE = re.compile(
    r"(cell[- ]lines?|cells|lines)\s*(?:\(|:|,|such as|including|namely|were|was|of|from|;)?\s*"
    r"(?:[\w\-/.]+\s*(?:,|and|or|/|;)\s*){0,8}$", re.I)
LIST_SENT = re.compile(r"\bcell[- ]?lines?\b|\bcells\b", re.I)
CODE_TOKEN = re.compile(r"\b(?:[A-Z][A-Za-z]*-?\d+[A-Za-z0-9\-]*|HeLa|Jurkat|Daudi|Raji|HepG2|Huh7|MCF7|A549|"
                        r"HEK293T?|U2OS|THP-1|K562|SH-SY5Y)\b")
TABLE_ROW = re.compile(r"cell[- ]?lines?|ATCC|RRID|CVCL|Cellosaurus|DSMZ|ECACC|experimental models", re.I)
RRID = re.compile(r"RRID\s*:?\s*(CVCL[_ ]?[A-Z0-9]{4})", re.I)
ABBREV = re.compile(r"\b([A-Za-z][a-z\-]+(?:\s+[A-Za-z\-]+){0,4})\s*\(([A-Z][A-Za-z]{1,5})s?\)")

# --- usage qualifiers
CRITICISM = re.compile(
    r"misidentif|cross[- ]?contaminat|\bICLAC\b|HeLa (derivative|contaminat)|known to be|"
    r"problematic|\bavoid|not (been )?used|were not used|was not used|excluded|"
    r"(?:is|are|was|were) (?:a |an )?(?:contaminated|misidentified)|replaced", re.I)
CLEAN_CONTAM = re.compile(r"(free (of|from)|no|without|negative for|absence of)\s+(cross[- ]?)?contaminat", re.I)
STR_CLAIM = re.compile(
    r"\bSTR\b|short[- ]tandem[- ]repeats?|microsatellite (?:profil|analysis|typing|genotyp)|"
    r"authenticat|cell line verification|DNA fingerprint|genotyp(?:ed|ing) .{0,30}cell", re.I)
STR_NEGATIVE = re.compile(
    r"\b(not|never|without|no)\b[^.]{0,40}(authenticat|STR|profil|tested|verified)|"
    r"(authenticat\w*|STR|profil\w*)[^.]{0,30}\b(was|were|has|have|is|are)\s+not\b|"
    r"(lack of|absence of)\s+(authenticat|STR)", re.I)
STR_GENERIC = re.compile(r"\ball\b|\bcell lines\b|\bwere authenticated\b|\bhave been authenticated\b", re.I)
SENT_SPLIT = re.compile(r"(?<=[.!?])\s+(?=[A-Z(\[])")

CONFIDENCE = {  # (evidence type, alias mode) -> confidence
    ("rrid", "any"): "high", ("source", "normal"): "high", ("source", "strict"): "high",
    ("cell_noun", "normal"): "high", ("cell_noun", "strict"): "medium",
    ("list", "normal"): "medium", ("table", "normal"): "medium",
    ("list", "strict"): "low", ("table", "strict"): "low",
    ("list_intro", "normal"): "high", ("list_intro", "strict"): "medium",
}


def split_sentences(text):
    return [p for p in SENT_SPLIT.split(text) if p.strip()]


def tier_base(tier):
    # NON_VERIFIABLE added 2026-12-13 (user decision): a tier, not a matching rule; no existing match changes.
    return {"CRITICAL_NO_STOCK": "high", "ACTIONABLE_REPLACEMENT": "medium", "CELLOSAURUS_CONTAMINATED": "low",
            "NON_VERIFIABLE": "medium"}[tier]


def defined_abbreviations(texts):
    """Letter-only abbreviations defined as 'long form (ABBR)' whose letters follow the long form in order."""
    out = set()
    for t in texts:
        for m in ABBREV.finditer(t):
            long_form, ab = m.group(1).lower(), m.group(2)
            words = long_form.split()[-4:]
            if not words or ab.lower()[0] not in {w[0] for w in words}:
                continue
            rest, i = "".join(words), 0
            for ch in ab.lower():
                i = rest.find(ch, i)
                if i < 0:
                    break
                i += 1
            else:
                out.add(ab)
    return out


class Detector:
    def __init__(self, db):
        self.entries = {e["ac"]: e for e in db["cell_lines"]}
        self.index = collections.defaultdict(list)
        self.max_words = 1
        for e in db["cell_lines"]:
            for a in e["match_aliases"]:
                if a["mode"] == "off":
                    continue
                k = norm_key(norm_text(a["text"]))
                if len(k) < 2:
                    continue
                self.index[k].append({"ac": e["ac"], **a})
                self.max_words = max(self.max_words, len(a["text"].split()))
        self.max_words = min(self.max_words, 5)

    # ------------------------------------------------------------------ candidates
    def candidates(self, s):
        toks = []
        for m in WORD.finditer(s):
            a, b = m.start(), m.end()
            t = s[a:b]
            while t and t[-1] in ".'’”\"":
                t, b = t[:-1], b - 1
            if t.endswith(("'s", "’s")):
                t, b = t[:-2], b - 2
            t2 = t.lstrip("'’“\"")
            a += len(t) - len(t2)
            if t2:
                toks.append((a, b))
        out, i = [], 0
        while i < len(toks):
            hit = None
            for n in range(min(self.max_words, len(toks) - i), 0, -1):
                a, b = toks[i][0], toks[i + n - 1][1]
                span = s[a:b]
                refs = self.index.get(norm_key(span))
                if refs and len(norm_key(span)) >= 2:
                    hit = (n, a, b, span, refs)
                    break
            if hit:
                n, a, b, span, refs = hit
                out.append({"start": a, "end": b, "span": span, "refs": refs})
                i += n
            else:
                i += 1
        return out

    # ------------------------------------------------------------------ judge one candidate
    def judge(self, c, s, ctx):
        span, a, b = c["span"], c["start"], c["end"]
        before, after = s[:a], s[b:]
        refs = [r for r in c["refs"] if r["mode"] == "normal" or span == norm_text(r["text"])]
        if not refs:
            return None, "case_or_spelling"
        strict = all(r["mode"] == "strict" for r in refs)
        rr = RRID.search(after[:80])
        rrid_ac = re.sub(r"CVCL[_ ]?", "CVCL_", rr.group(1).upper()) if rr else None
        if rrid_ac:
            if rrid_ac not in {r["ac"] for r in refs}:
                return None, "rrid_points_to_another_line"
            refs = [r for r in refs if r["ac"] == rrid_ac]
        if CONTINUATION.match(after):
            return None, "name_continues (e.g. HEK 293T)"
        if CONSTRUCT.match(after):
            return None, "construct_marker (e.g. YAP*)"
        if NEG_RIGHT.match(after):
            return None, "reagent_or_non_cell_context"
        if NEG_LEFT.search(before[-12:]):
            return None, "reagent_or_non_cell_context"
        if strict and span in STRICT_STOP:
            return None, "lab_vocabulary_stoplist"
        if strict:
            pm = re.search(r"([A-Za-z0-9][A-Za-z0-9\-/]*)[\s-]$", before)
            if pm and re.fullmatch(r"(?=.*[A-Z0-9])[A-Z0-9][A-Za-z0-9\-/]*", pm.group(1)) \
                    and pm.group(1) not in BANK_WORDS and not pm.group(1).istitle():
                return None, "name_has_prefix (e.g. CHO K1)"
            if span in ctx["abbreviations"]:
                return None, "abbreviation_defined_in_paper"
        window = s[max(0, a - 60): b + 30]
        for pat, labels in SPECIES_WORDS.items():
            if re.search(pat, window, re.I):
                ok = [r for r in refs if any(l in sp["label"] for sp in self.entries[r["ac"]]["species"] for l in labels)]
                if not ok:
                    return None, "species_contradiction"
                refs = ok
        # entity evidence (required)
        # a criticising sentence counts as context: it is then reported as FALSE_POSITIVE_AVOIDED, never as use
        culture = bool(CULTURE_CTX.search(ctx.get("near", s))) or bool(CRITICISM.search(s))
        neighbour_list = bool(re.search(r"[,/;]|\band\b", s[max(0, a - 6):a] + after[:6]) and
                              CODE_TOKEN.search(s[max(0, a - 40):a] + " " + after[:40]))
        list_intro = bool(CELL_NOUN_BEFORE.search(before[-160:]))
        if rrid_ac:
            ev = "rrid"
        elif strict:
            if STRICT_SOURCE_AFTER.match(after):
                ev = "source"
            elif LETTER_DIGIT.fullmatch(span.replace("-", "")):
                return None, "letter_digit_code_without_source (e.g. T1, R1)"
            elif STRICT_CELL_AFTER.match(after) and culture:
                ev = "cell_noun"
            elif list_intro and culture:
                ev = "list_intro"
            elif neighbour_list and LIST_OUTRO.match(after) and culture:
                ev = "list_intro"
            elif neighbour_list and LIST_SENT.search(s) and SOURCE_AFTER.search(s):
                ev = "list"
            elif ctx["kind"] == "table" and TABLE_ROW.search(s):
                ev = "table"
            else:
                return None, "no_cell_line_evidence"
        elif SOURCE_AFTER.search(after[:70]):
            ev = "source"
        elif CELL_NOUN_AFTER.match(after[:45]):
            ev = "cell_noun"
        elif ctx["kind"] == "table" and TABLE_ROW.search(s):
            ev = "table"
        elif LIST_SENT.search(s) and list_intro:
            ev = "list_intro"
        elif LIST_SENT.search(s) and neighbour_list:
            ev = "list"
        else:
            return None, "no_cell_line_evidence"
        conf = CONFIDENCE[("rrid", "any")] if ev == "rrid" else CONFIDENCE[(ev, "strict" if strict else "normal")]
        return {"refs": refs, "evidence_type": ev, "confidence": conf, "strict": strict}, "accepted"

    def rrid_hits(self, s):
        for m in RRID.finditer(s):
            ac = re.sub(r"CVCL[_ ]?", "CVCL_", m.group(1).upper())
            if ac in self.entries:
                yield ac, m.start(), m.end()

    # ------------------------------------------------------------------ public: one sentence (used by whole-text hints)
    def find(self, sentence, kind="p", abbreviations=frozenset()):
        s = norm_text(sentence)
        ctx = {"kind": kind, "abbreviations": abbreviations}
        out = []
        for c in self.candidates(s):
            res, _ = self.judge(c, s, ctx)
            if res:
                out.append({"ac": res["refs"][0]["ac"], "alias": res["refs"][0]["text"], "span": c["span"]})
        return out


def analyse_blocks(blocks, det):
    """blocks: [{'section','text','kind'}] from the Methods section. Returns (findings, stats)."""
    sentences = []
    for b in blocks:
        text = norm_text(b["text"])
        for s in (split_sentences(text) if b["kind"] == "p" else [text]):
            sentences.append((s, b["section"], b["kind"]))
    abbreviations = defined_abbreviations(s for s, _, _ in sentences)
    claims = [k for k, (s, _, _) in enumerate(sentences) if STR_CLAIM.search(s) and not STR_NEGATIVE.search(s)]
    rejected = collections.Counter()
    reject_examples = collections.defaultdict(list)
    findings = {}

    def add(key, refs, k, s, sec, a, b, ev, conf, strict):
        f = findings.setdefault(key, {"refs": refs, "evidence": [], "mentions": 0, "_k": [], "conf": [], "evt": []})
        f["mentions"] += 1
        f["_k"].append(k)
        f["conf"].append(conf)
        f["evt"].append(ev)
        critic = bool(CRITICISM.search(s)) and not CLEAN_CONTAM.search(s)
        if len(f["evidence"]) < 3:
            f["evidence"].append({"sentence": s[:700], "match": [a, b], "matched_text": s[a:b],
                                  "alias": refs[0]["text"] if refs else s[a:b], "section": sec,
                                  "evidence_type": ev, "confidence": conf, "criticism_context": critic})

    for k, (s, sec, kind) in enumerate(sentences):
        near = " ".join(x[0] for x in sentences[max(0, k - 1):k + 2])
        ctx = {"kind": kind, "abbreviations": abbreviations, "near": near}
        for ac, a, b in det.rrid_hits(s):
            ref = {"ac": ac, "text": det.entries[ac]["name"], "mode": "normal", "shared_outside_db": [],
                   "shared_inside_db": []}
            add((ac,), [ref], k, s, sec, a, b, "rrid", "high", False)
        for c in det.candidates(s):
            res, why = det.judge(c, s, ctx)
            if not res:
                rejected[why] += 1
                if len(reject_examples[why]) < 3:
                    reject_examples[why].append(s[max(0, c["start"] - 50): c["end"] + 40])
                continue
            key = tuple(sorted({r["ac"] for r in res["refs"]}))
            add(key, res["refs"], k, s, sec, c["start"], c["end"], res["evidence_type"], res["confidence"],
                res["strict"])

    out = []
    for key, f in findings.items():
        ents = [det.entries[ac] for ac in key]
        ents.sort(key=lambda e: -SEVERITY_ORDER.index(tier_base(e["tier"])))
        e = ents[0]
        rrid = "rrid" in f["evt"]
        outside = sorted({o for r in f["refs"] for o in r.get("shared_outside_db", [])})
        ambiguous = (bool(outside) or len(key) > 1) and not rrid
        multi = len(key) > 1 and not outside
        best_conf = max(f["conf"], key=["low", "medium", "high"].index)
        used = [ev for ev in f["evidence"] if not ev["criticism_context"]]
        flags, str_claim = [], None
        sev = tier_base(e["tier"])
        if not used:
            sev, flags = "info", ["FALSE_POSITIVE_AVOIDED"]
        else:
            if ambiguous:
                flags.append("MULTIPLE_DB_CANDIDATES" if multi else "HOMONYM_VERIFY_ID")
            if best_conf == "low":
                flags.append("LOW_CONFIDENCE")
                sev = SEVERITY_ORDER[max(2, SEVERITY_ORDER.index(sev) - 1)]
            if e["tier"] == "CRITICAL_NO_STOCK" and claims:
                local = [c for c in claims if any(abs(c - k) <= 2 for k in f["_k"])]
                chosen = local[:1] or [c for c in claims if STR_GENERIC.search(sentences[c][0])][:1]
                if chosen:
                    str_claim = {"sentence": sentences[chosen[0]][0][:700], "scope": "local" if local else "paper_wide"}
                    flags.append("IMPOSSIBLE_STR_CLAIM")
                    sev = "critical" if (local and not ambiguous and best_conf == "high") else "high"
            flags.append(e["tier"])
        out.append({
            "cell_line": e["name"], "ac": e["ac"], "tier": e["tier"], "iclac_id": e["iclac_id"],
            "candidates": [{"ac": x["ac"], "name": x["name"], "tier": x["tier"]} for x in ents] if len(ents) > 1 else [],
            "severity": sev, "confidence": best_conf, "flags": flags, "needs_verification": ambiguous,
            "evidence_types": sorted(set(f["evt"])), "mentions": f["mentions"], "evidence": f["evidence"],
            "str_claim": str_claim, "cellosaurus_status": e["cellosaurus_status"],
            "via_parent_line": e["via_parent_line"], "cellosaurus_evidence": e["cellosaurus_evidence"],
            "evidence_pubmed": e["evidence_pubmed"], "authentic_stock": e["authentic_stock"],
            "catalogue": [c for c in e["catalogue"] if not c["discontinued"]][:6],
            "shared_with_other_lines": outside[:3] if ambiguous else [],
        })
    # an AC found both alone (e.g. RRID) and inside an ambiguous group: keep the unambiguous one only
    solo = {f["ac"] for f in out if not f["candidates"]}
    out = [f for f in out if not f["candidates"] or not any(c["ac"] in solo for c in f["candidates"])]
    out.sort(key=lambda x: -SEVERITY_ORDER.index(x["severity"]))
    stats = {"sentences": len(sentences), "str_claims": len(claims), "engine": ENGINE_VERSION,
             "candidates_rejected": dict(rejected),
             "reject_examples": {k: v for k, v in reject_examples.items()}}
    return out, stats


def max_sev(findings):
    return max((f["severity"] for f in findings), key=SEVERITY_ORDER.index, default="none")
