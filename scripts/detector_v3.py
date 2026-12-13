"""CellLedger detection engine (v3). Not in production until measured on fresh held-out papers.

Same contract as detector.py (v2): Detector(db), analyse_blocks(blocks, det) -> (findings, stats), same finding
keys, plus 'mention_kinds', 'derived_names' and 'acknowledged'. Deterministic rules only; every candidate is
ACCEPTED with an evidence type or REJECTED with a written reason.

Changes from v2 (each one traced to a measured error, see docs/ENGINE_V3.md):
  1. Sentence splitter keeps abbreviations together (Cat. No., Co., Ltd., et al., Fig., St. Louis).
  2. Criticism vocabulary narrowed (no 'replaced', bare 'excluded', bare 'known to be'). A sentence that both
     criticises the line and uses it is a USE, flagged ACKNOWLEDGED_BY_AUTHORS (user decision 2026-12-13).
  3. Enumeration parser: every member of a list gets the evidence of its head ('cell lines ... :') or tail
     ('... cells', '... cell lines'). '/' separates two names (HepG2/SMMC-7721).
  4. Species check reads only the words attached to the mention, after removing reagents (fetal bovine serum,
     goat anti-mouse) and host animals of xenografts (cells/mouse, injected into nude mice). 'human' wins.
  5. Derived names (SMMC-7721-shNC, BT20-luc, HepG2-DDP) count as the parent line, flagged in 'derived_names'.
  6. Strict aliases split in two: codes with letters and digits, 4+ characters (U-937, HEp-2, BT20) accept any
     experimental verb as context; short words and 2-3 character codes keep the v2 culture context. Codes of
     2 letters + 1 digit (LO2, TE2) need a cell noun or a cell-line list AND a culture word in the same sentence.
  7. Mentions that are data, not material (DepMap, CCLE, GEO, cross-validation...) -> DATA_ONLY_MENTION, info.
  8. Mentions inside a literature-search paragraph (search terms, PubMed, systematic review) -> STUDIED_NOT_USED.
  9. STR flag: only an explicit STR / short tandem repeat / DNA fingerprinting claim; wider negation (could not,
     not available, does not exist); 'STR revealed ... HeLa' means the authors found the problem: no flag.
"""
import collections
import re
import unicodedata

ENGINE_VERSION = "3.0"
SEVERITY_ORDER = ["none", "info", "low", "medium", "high", "critical"]

DASHES = dict.fromkeys(map(ord, "‐‑‒–—−﹣－­"), "-")


def norm_text(s):
    return unicodedata.normalize("NFKC", s or "").translate(DASHES).replace(" ", " ")


def norm_key(s):
    return re.sub(r"[\s\-_]", "", s).lower()


# v3: '/' ends a token (HepG2/SMMC-7721). An alias that contains '/' still matches as a multi-token n-gram.
WORD = re.compile(r"[^\s,;:()\[\]{}\"“”<>=|/]+")
BANK_WORDS = {"ATCC", "DSMZ", "ECACC", "JCRB", "RIKEN", "KCB", "CCL", "CRL", "HTB", "ACC", "RCB", "BNCC", "CCTCC", "NCI"}

# --- rejection rules (v2, unchanged unless noted)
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
# v3: species words that describe a reagent or a host animal, never the cells themselves
REAGENT_SPECIES = re.compile(
    r"(?:(?:fetal|foetal|newborn|neonatal|adult|normal|heat[- ]inactivated|donor)\s+)?"
    r"(?:bovine|calf|horse|goat|donkey|rabbit|mouse|murine|rat|chicken|porcine|pig|sheep|equine|human)\s+"
    r"(?:serum|sera|albumin|IgG|IgM|immunoglobulin\w*|anti\w*|monoclonal|polyclonal|antibod\w*|mAb|pAb|secondary|"
    r"plasma|collagen|insulin|transferrin|fibronectin|laminin|EGF|FGF)\b|"
    r"\banti-?\s?(?:mouse|rat|rabbit|goat|human|chicken|sheep|donkey)\b|"
    r"(?:nude|BALB/c|NOD|SCID|NSG|NCG|athymic|immunodeficient|C57BL/6\w*|female|male)\s+(?:[\w\-]+\s+){0,2}"
    r"(?:mice|mouse|rats?)\b|"
    r"\b(?:mice|mouse|rats?)\b\s+(?:were|was)\s+(?:\w+\s+)?(?:injected|implanted|inoculated|transplanted|engrafted)|"
    r"\b(?:into|per|each|of)\s+(?:the\s+)?(?:[\w\-]+\s+){0,3}?(?:mice|mouse|rats?)\b|cells?\s*/\s*(?:mouse|mice|rat)|"
    r"\b(?:mouse|mice|rat)\s+(?:model|xenograft|tumou?r model|study|experiment)s?\b", re.I)
HUMAN_WORD = re.compile(r"\bhuman\b", re.I)
ATTACH_CUT = re.compile(r"[;:,]|\b(?:and|with|from|into|than|versus|vs|while|whereas|but|or)\b", re.I)

SOURCE_AFTER = re.compile(
    r"\b(ATCC|DSMZ|ECACC|JCRB|RIKEN|RCB ?\d|KCB|CRL[- ]?\d|HTB[- ]?\d|CCL[- ]?\d|ACC ?\d|BNCC|CCTCC|Procell|"
    r"Pricella|iCell|Cobioer|Cell ?Bank|Cell Resource Cent|Type Culture Collection|Chinese Academy|"
    r"Shanghai Institutes?|purchased|obtained|provided by|gift from|kindly)\b", re.I)
STRICT_SOURCE_AFTER = re.compile(  # v3: ')' first ('type 2 (HEp-2) cells (ATCC'), 'X human glioma cells (', catalogue no.
    r"^\)?\s*(?:(?:[a-z][a-z\-]+\s){0,3}(?:cells?|cell[- ]lines?)\s*)?(?:\((?=[^)]{0,80}\b(?:ATCC|DSMZ|ECACC|JCRB|"
    r"RIKEN|RCB|KCB|CRL|HTB|CCL|ACC|BNCC|CCTCC|Procell|Pricella|iCell|Cobioer|Cell ?Bank|Type Culture|"
    r"Chinese Academy|purchased|obtained|provided|gift|cat(?:alog(?:ue)?)?\.?\s?(?:no|number|#)|RRID)\b)"
    r"|(?:were |was )?(?:purchased|obtained|provided|acquired) (?:from|by)\b)", re.I)
STRICT_CELL_AFTER = re.compile(r"^\)?\s*(?:\([^)]{0,60}\)\s*)?(?:[a-z][a-z\-]+\s){0,3}(cells?|cell[- ]lines?)\b")
LIST_OUTRO = re.compile(r"^[^.;]{0,80}?\)?\s*(cell[- ]lines?)\b", re.I)
CULTURE_CTX = re.compile(
    r"cultur|maintain|\bgrown\b|\bgrow\b|passag|DMEM|RPMI|\bMEM\b|F-?12\b|FBS|fetal (?:bovine|calf) serum|"
    r"seeded|plated|transfect|purchased|obtained|ATCC|cell bank|incubat|subcultur|cell lines?\b", re.I)
# v3: wider context for distinctive strict codes (U-937, HEp-2, BT20): any experimental verb
USE_CTX = re.compile(
    CULTURE_CTX.pattern + r"|infect|inject|implant|inoculat|xenograft|transduc|treated|treatment|expos|stimulat|"
    r"\blys(?:ed|is|ate)|harvest|\bMOI\b|multiplicity of infection|knock|overexpress|silenc|co-?cultur|"
    r"proliferat|viability|cytotox|apoptosis|migrat|invasion|immunofluoresc|western blot|qPCR|RT-PCR", re.I)
LETTER_DIGIT = re.compile(r"[A-Za-z]{1,2}\d")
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

# --- v3 enumeration parser
SEP_L = re.compile(r"(?:,\s*(?:and\s+|or\s+)?|;\s*|\s*/\s*|\s+(?:and|or|&)\s+)$")
SEP_R = re.compile(r"^(?:\s*,\s*(?:and\s+|or\s+)?|\s*;\s*|\s*/\s*|\s+(?:and|or|&)\s+)")
PAREN_L = re.compile(r"\s*\([^()]{0,90}\)$")
PAREN_R = re.compile(r"^\s*\([^()]{0,90}\)")
ITEM_L = re.compile(r"([A-Za-z0-9][\w\-.]*(?: [A-Z0-9][\w\-]*)?)$")
ITEM_R = re.compile(r"^([A-Za-z0-9][\w\-]*(?:\.\d+)?(?: [A-Z0-9][\w\-]*)?)")
LIST_HEAD = re.compile(  # 'cell lines (', 'cell lines was tested:', 'cell lines used in this study were'
    r"(?:cell[- ]lines?|cells|lines)\b(?:\s+(?:were|was|are|is|used|tested|utili[sz]ed|employed|included|selected|"
    r"studied|examined|investigated|analy[sz]ed|chosen|as follows|in this study|in the present study|here|"
    r"listed below|below)){0,4}\s*(?::|\(|such as|including|namely|,)?\s*$", re.I)
LIST_TAIL = re.compile(
    r"^\s*\)?\s*(?:\([^()]{0,60}\)\s*)?(?:[a-z][a-z\-]+\s){0,2}(cells?|cell[- ]lines?|cultures?|xenografts?)\b", re.I)

# --- v3 derived names: suffix appended to a parent line name (knock-down, reporter, resistant sublines)
DERIVED = re.compile(
    r"^-(?:sh|si|sg|NC|KD|KO|OE|oe|luc|Luc|LUC|GFP|gfp|EGFP|RFP|mCherry|tdTomato|Vec|vec|vector|Vector|EV|"
    r"ctrl|Ctrl|CTRL|Cas9|cas9|Mock|mock|DDP|ADR|5-?FU|OXA|PTX|TAX|R\b)[A-Za-z0-9\-]*")

# --- usage qualifiers
CRITICISM = re.compile(  # v3: narrowed (v2 also matched 'replaced', bare 'excluded', bare 'known to be', 'avoid')
    r"misidentif|mis-identif|cross[- ]?contaminat|contaminated (?:with|by) HeLa|\bICLAC\b|"
    r"HeLa[- ](?:derivative|derived|contaminat|marker|subline)|(?:derivative|subline|contaminant)s? of HeLa|"
    r"known to be (?:a |an )?(?:HeLa|contaminated|misidentified|derivative)|problematic cell lines?|"
    r"(?:is|are|was|were|been) (?:a |an )?(?:contaminated|misidentified)|not authentic|"
    r"\bavoid(?:ed|ing)? (?:using|the use)|(?:were|was) not used|not (?:been )?used in (?:this|our|the present) study|"
    r"excluded from (?:the |our |further |all )?(?:analys|data|study|experiment)|"
    r"replaced (?:by|with) (?:an? )?(?:authentic|another|different|authenticated)", re.I)
CLEAN_CONTAM = re.compile(r"(free (of|from)|no|without|negative for|absence of)\s+(cross[- ]?)?contaminat", re.I)
WETLAB = re.compile(
    r"cultur(?:ed|ing)|maintained|\bgrown\b|passag|subcultur|seeded|plated|transfect|transduc|infect(?:ed|ion)|"
    r"inject|implant|inoculat|treated|incubated|harvested|\blysed\b|exposed to|stimulated|co-?cultur|purchased|"
    r"(?:were|was) (?:used|employed) (?:as|in|for|here)|DMEM|RPMI|\bMEM\b|\bFBS\b|fetal (?:bovine|calf) serum|"
    r"\bATCC\b|cell bank", re.I)
DATA_CTX = re.compile(
    r"DepMap|\bCCLE\b|Cancer Cell Line Encyclopedia|\bGDSC\b|Genomics of Drug Sensitivity|\bGEO\b|\bGSE\d+|"
    r"\bTCGA\b|ArrayExpress|\bLINCS\b|Connectivity Map|\bCMap\b|\bACH-\d+|\bdata ?sets?\b|downloaded|"
    r"publicly available|in silico|cross-validation|\bLOOCV\b|training (?:set|data)|\btest set\b|held-out|"
    r"benchmark", re.I)
LIT_SEARCH = re.compile(
    r"search terms?|search strateg|literature (?:search|review)|systematic (?:review|search|literature)|"
    r"\bPRISMA\b|bibliometric|the search yielded|"
    r"(?:PubMed|MEDLINE|Web of Science|Scopus|Embase|Google Scholar)\b[^.]{0,80}\bsearch|"
    r"\bsearch\w*\b[^.]{0,80}\b(?:PubMed|MEDLINE|Web of Science|Scopus|Embase|Google Scholar)|"
    r"(?:articles?|records?|publications?|papers?) (?:were|was) (?:screened|retrieved|identified|included)", re.I)

# --- STR
STR_CLAIM = re.compile(  # v3: explicit STR-family method only ('authenticated' alone no longer counts)
    r"(?-i:\bSTRs?\b)|short[- ]tandem[- ]repeats?|microsatellite (?:profil|analysis|typing|genotyp)|"
    r"DNA fingerprint", re.I)
STR_NEGATIVE = re.compile(
    r"\b(?:not|never|without|no|none|neither|nor|unable|cannot|can't|could not|lack(?:s|ed|ing)?|absence)\b"
    r"[^.]{0,60}(?:authenticat|STR|short tandem|profil|fingerprint|tested|verified|reference)|"
    r"(?:authenticat\w*|STR|short tandem repeat\w*|profil\w*|fingerprint\w*)[^.]{0,30}"
    r"\b(?:was|were|has|have|had|is|are|could|can|did|does|do)\s+not\b|"
    r"(?:lack of|absence of)\s+(?:authenticat|STR)|\b(?:not|un)available\b|\b(?:does|do) not exist|"
    r"\bno (?:validated|reference|authentic|available)\b|\bnot possible\b|\bimpossible\b", re.I)
STR_REVEALS = re.compile(
    r"(?:STR|short tandem repeat|fingerprint)\w*[^.]{0,120}\b(?:reveal|show|indicat|confirm|demonstrat|found|"
    r"identif|match)\w*[^.]{0,80}(?:HeLa|contaminat|misidentif|not match|mismatch|derivative|identical to)", re.I)
STR_GENERIC = re.compile(r"\ball\b|\bcell lines\b|\bwere authenticated\b|\bhave been authenticated\b", re.I)

# --- sentence splitting (v3: abbreviations do not end a sentence)
SENT_SPLIT = re.compile(r"(?<=[.!?])\s+(?=[A-Z(\[])")
ABBR_ALWAYS = {"Cat", "cat", "No", "no", "Nos", "nos", "Nr", "Fig", "Figs", "fig", "figs", "Suppl", "suppl", "Ref",
               "Refs", "ref", "Eq", "Eqs", "St", "Ste", "Mt", "Dr", "Prof", "approx", "Approx", "ca", "cf", "vs",
               "e.g", "i.e", "resp", "Lot", "lot", "Cat.No", "cat.no"}
ABBR_SOFT = {"Co", "CO", "Inc", "INC", "Ltd", "LTD", "Corp", "al", "etc", "Biotech", "Tech", "Sci", "Lab", "Labs",
             "Dept", "Univ", "Ave", "Rd", "Blvd", "Jr", "Bio", "Med", "Chem"}


def _glue(prev, nxt):
    m = re.search(r"(\S+)\.$", prev)
    if not m:
        return False
    w = m.group(1).lstrip("([\"'“")
    if w in ABBR_ALWAYS:
        return True
    if w in ABBR_SOFT and nxt[:1] in "([":
        return True
    return w in ("Co", "CO") and bool(re.match(r"(?:Ltd|LTD|Limited|KG|Inc|LLC)\b", nxt))


def split_sentences(text):
    out = []
    for p in SENT_SPLIT.split(text):
        if not p.strip():
            continue
        if out and _glue(out[-1], p):
            out[-1] = out[-1] + " " + p
        else:
            out.append(p)
    return out


CONFIDENCE = {  # (evidence type, alias mode) -> confidence
    ("rrid", "any"): "high", ("source", "normal"): "high", ("source", "strict"): "high",
    ("cell_noun", "normal"): "high", ("cell_noun", "strict"): "medium",
    ("list", "normal"): "medium", ("table", "normal"): "medium",
    ("list", "strict"): "low", ("table", "strict"): "low",
    ("list_intro", "normal"): "high", ("list_intro", "strict"): "medium",
}


def tier_base(tier):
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


def is_strict_code(span):
    """Distinctive strict alias: letters and digits, 4+ characters without spaces (U-937, HEp-2, BT20, L-02)."""
    compact = span.replace(" ", "")
    return bool(re.search(r"\d", span) and re.search(r"[A-Za-z]", span) and len(compact) >= 4
                and not LETTER_DIGIT.fullmatch(compact.replace("-", "")))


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
            if not hit:  # v3: parent name + derived suffix inside one token (SMMC-7721-shNC)
                a, b = toks[i]
                tok = s[a:b]
                for k in [m.start() for m in re.finditer("-", tok)][::-1]:
                    refs = self.index.get(norm_key(tok[:k]))
                    if refs and len(norm_key(tok[:k])) >= 2 and DERIVED.match(tok[k:]):
                        hit = (1, a, a + k, tok[:k], refs)
                        break
            if hit:
                n, a, b, span, refs = hit
                out.append({"start": a, "end": b, "span": span, "refs": refs})
                i += n
            else:
                i += 1
        return out

    # ------------------------------------------------------------------ enumeration around a candidate
    @staticmethod
    def _code_like(t):
        if not re.search(r"[A-Za-z]", t):  # '0.1', '10' are values, not names
            return False
        return bool(re.search(r"\d", t) or re.fullmatch(r"[A-Z][A-Za-z]*[A-Z][A-Za-z]*", t) or CODE_TOKEN.fullmatch(t))

    def list_bounds(self, s, a, b):
        """(start, end, items) of the enumeration holding s[a:b], or None when it stands alone."""
        start, end, n = a, b, 1
        pos = a
        while True:
            m = SEP_L.search(s[:pos])
            if not m:
                break
            p = m.start()
            mp = PAREN_L.search(s[:p])
            p = mp.start() if mp else p
            mi = ITEM_L.search(s[:p])
            if not mi or not self._code_like(mi.group(1).split()[0]):
                break
            pos = start = mi.start()
            n += 1
        pos = b
        while True:
            mp = PAREN_R.match(s[pos:])
            q = pos + (mp.end() if mp else 0)
            m = SEP_R.match(s[q:])
            if not m:
                end = q if mp else end
                break
            mi = ITEM_R.match(s[q + m.end():])
            if not mi or not self._code_like(mi.group(1).split()[0]):
                end = q if mp else end
                break
            pos = end = q + m.end() + mi.end()
            n += 1
        return (start, end, n) if n >= 2 else None

    # ------------------------------------------------------------------ species: words attached to the mention
    @staticmethod
    def attached_context(s, a, b, lb):
        start = lb[0] if lb else a
        end = lb[1] if lb else b
        left = REAGENT_SPECIES.sub(" ", s[max(0, start - 50):start])
        cuts = list(ATTACH_CUT.finditer(left))
        left = left[cuts[-1].end():] if cuts else left
        right = s[end:end + 80]
        mp = re.match(r"^\s*(?:cells?\s*|cell lines?\s*)?\([^()]{0,80}\)", right)
        right = mp.group(0) if mp else (ATTACH_CUT.split(right[:30])[0] if right[:30] else "")
        right = REAGENT_SPECIES.sub(" ", right)
        return left, right

    # ------------------------------------------------------------------ judge one candidate
    def judge(self, c, s, ctx):
        span, a, b = c["span"], c["start"], c["end"]
        refs = [r for r in c["refs"] if r["mode"] == "normal" or span == norm_text(r["text"])]
        if not refs:
            return None, "case_or_spelling"
        derived = None
        dm = DERIVED.match(s[b:])
        if dm:
            derived = s[a:b + dm.end()]
            b_eff = b + dm.end()
        else:
            b_eff = b
        before, after = s[:a], s[b_eff:]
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
        lb = self.list_bounds(s, a, b_eff)
        left, right = self.attached_context(s, a, b_eff, lb)
        attached = left + " " + right
        if not HUMAN_WORD.search(left):
            for pat, labels in SPECIES_WORDS.items():
                if re.search(pat, attached, re.I):
                    ok = [r for r in refs if any(l in sp["label"] for sp in self.entries[r["ac"]]["species"]
                                                 for l in labels)]
                    if not ok:
                        return None, "species_contradiction"
                    refs = ok
        # entity evidence (required)
        near = ctx.get("near", s)
        culture = bool(CULTURE_CTX.search(near)) or bool(CRITICISM.search(s))
        code = strict and is_strict_code(span)
        use_ctx = culture or (code and bool(USE_CTX.search(near)))
        neighbour_list = bool(re.search(r"[,/;]|\band\b", s[max(0, a - 6):a] + after[:6]) and
                              CODE_TOKEN.search(s[max(0, a - 40):a] + " " + after[:40]))
        list_intro = bool(CELL_NOUN_BEFORE.search(before[-160:]))
        if lb:  # v3: the whole enumeration shares the evidence of its head or tail
            list_intro = list_intro or bool(LIST_HEAD.search(s[max(0, lb[0] - 160):lb[0]])) \
                or bool(LIST_TAIL.match(s[lb[1]:]))
        list_source = bool(lb and STRICT_SOURCE_AFTER.match(s[lb[1]:]))
        if rrid_ac:
            ev = "rrid"
        elif strict:
            compact = span.replace("-", "").replace(" ", "")
            if STRICT_SOURCE_AFTER.match(after) or list_source:
                ev = "source"
            elif LETTER_DIGIT.fullmatch(compact):
                # v3: 2 letters + 1 digit (LO2, TE2): cell noun or cell-line list AND a culture word in the sentence
                if len(compact) >= 3 and (STRICT_CELL_AFTER.match(after) or list_intro) and CULTURE_CTX.search(s):
                    ev = "cell_noun" if STRICT_CELL_AFTER.match(after) else "list_intro"
                else:
                    return None, "letter_digit_code_without_source (e.g. T1, R1)"
            elif STRICT_CELL_AFTER.match(after) and use_ctx:
                ev = "cell_noun"
            elif list_intro and use_ctx:
                ev = "list_intro"
            elif neighbour_list and LIST_OUTRO.match(after) and use_ctx:
                ev = "list_intro"
            elif neighbour_list and LIST_SENT.search(s) and SOURCE_AFTER.search(s):
                ev = "list"
            elif ctx["kind"] == "table" and TABLE_ROW.search(s):
                ev = "table"
            else:
                return None, "no_cell_line_evidence"
        elif SOURCE_AFTER.search(after[:70]) or list_source:
            ev = "source"
        elif CELL_NOUN_AFTER.match(after[:45]):
            ev = "cell_noun"
        elif ctx["kind"] == "table" and TABLE_ROW.search(s):
            ev = "table"
        elif list_intro and (LIST_SENT.search(s) or lb):
            ev = "list_intro"
        elif LIST_SENT.search(s) and neighbour_list:
            ev = "list"
        else:
            return None, "no_cell_line_evidence"
        conf = CONFIDENCE[("rrid", "any")] if ev == "rrid" else CONFIDENCE[(ev, "strict" if strict else "normal")]
        return {"refs": refs, "evidence_type": ev, "confidence": conf, "strict": strict, "derived": derived,
                "end": b_eff}, "accepted"

    def rrid_hits(self, s):
        for m in RRID.finditer(s):
            ac = re.sub(r"CVCL[_ ]?", "CVCL_", m.group(1).upper())
            if ac in self.entries:
                yield ac, m.start(), m.end()

    # ------------------------------------------------------------------ public: one sentence (whole-text hints)
    def find(self, sentence, kind="p", abbreviations=frozenset()):
        s = norm_text(sentence)
        ctx = {"kind": kind, "abbreviations": abbreviations}
        out = []
        for c in self.candidates(s):
            res, _ = self.judge(c, s, ctx)
            if res:
                out.append({"ac": res["refs"][0]["ac"], "alias": res["refs"][0]["text"], "span": c["span"]})
        return out


def mention_kind(s, block_lit, wet_paper, ev):
    """use | criticism | acknowledged_use | studied | data, for one accepted mention in sentence s.
    A physical source (RRID, bank, purchased from) is never read as a data-only mention."""
    critic = bool(CRITICISM.search(s)) and not CLEAN_CONTAM.search(s)
    wet = bool(WETLAB.search(s)) or ev in ("rrid", "source")
    if critic:
        return "acknowledged_use" if wet and not block_lit else "criticism"
    if block_lit:
        return "studied"
    if (DATA_CTX.search(s) or not wet_paper) and not wet:
        return "data"
    return "use"


WET_PAPER = re.compile(r"cultur|seeded|plated|transfect|passag|incubated|DMEM|RPMI|\bFBS\b|fetal (?:bovine|calf) serum|"
                       r"\bCO2\b|humidified|\bATCC\b|cell bank|purchased|obtained from|provided by|gift from", re.I)


def analyse_blocks(blocks, det):
    """blocks: [{'section','text','kind'}] from the Methods section. Returns (findings, stats)."""
    sentences = []
    for bi, b in enumerate(blocks):
        text = norm_text(b["text"])
        for s in (split_sentences(text) if b["kind"] == "p" else [text]):
            sentences.append((s, b["section"], b["kind"], bi))
    block_lit = {bi for bi, b in enumerate(blocks) if b["kind"] == "p" and LIT_SEARCH.search(norm_text(b["text"]))}
    wet_paper = any(WET_PAPER.search(s) for s, _, _, _ in sentences)
    abbreviations = defined_abbreviations(s for s, _, _, _ in sentences)
    claims = [k for k, (s, _, _, _) in enumerate(sentences)
              if STR_CLAIM.search(s) and not STR_NEGATIVE.search(s) and not STR_REVEALS.search(s)]
    rejected = collections.Counter()
    reject_examples = collections.defaultdict(list)
    kinds_total = collections.Counter()
    findings = {}

    def add(key, refs, k, s, sec, a, b, ev, conf, kind, derived=None):
        f = findings.setdefault(key, {"refs": refs, "mentions": [], "conf": [], "evt": []})
        f["conf"].append(conf)
        f["evt"].append(ev)
        kinds_total[kind] += 1
        f["mentions"].append({"k": k, "kind": kind, "derived": derived, "evidence": {
            "sentence": s[:700], "match": [a, b], "matched_text": s[a:b],
            "alias": refs[0]["text"] if refs else s[a:b], "section": sec, "evidence_type": ev, "confidence": conf,
            "criticism_context": kind in ("criticism", "acknowledged_use"), "mention_kind": kind}})

    for k, (s, sec, kind, bi) in enumerate(sentences):
        near = " ".join(x[0] for x in sentences[max(0, k - 1):k + 2])
        ctx = {"kind": kind, "abbreviations": abbreviations, "near": near}
        for ac, a, b in det.rrid_hits(s):
            ref = {"ac": ac, "text": det.entries[ac]["name"], "mode": "normal", "shared_outside_db": [],
                   "shared_inside_db": []}
            add((ac,), [ref], k, s, sec, a, b, "rrid", "high", mention_kind(s, bi in block_lit, wet_paper, "rrid"))
        for c in det.candidates(s):
            res, why = det.judge(c, s, ctx)
            if not res:
                rejected[why] += 1
                if len(reject_examples[why]) < 3:
                    reject_examples[why].append(s[max(0, c["start"] - 50): c["end"] + 40])
                continue
            key = tuple(sorted({r["ac"] for r in res["refs"]}))
            mk = mention_kind(s, bi in block_lit, wet_paper, res["evidence_type"])
            add(key, res["refs"], k, s, sec, c["start"], res["end"], res["evidence_type"], res["confidence"], mk,
                res["derived"])

    out = []
    for key, f in findings.items():
        ents = [det.entries[ac] for ac in key]
        ents.sort(key=lambda e: -SEVERITY_ORDER.index(tier_base(e["tier"])))
        e = ents[0]
        rrid = "rrid" in f["evt"]
        outside = sorted({o for r in f["refs"] for o in r.get("shared_outside_db", [])})
        ambiguous = (bool(outside) or len(key) > 1) and not rrid
        multi = len(key) > 1 and not outside
        kinds = collections.Counter(m["kind"] for m in f["mentions"])
        uses = [m for m in f["mentions"] if m["kind"] in ("use", "acknowledged_use")]
        conf_used = [m["evidence"]["confidence"] for m in uses] or f["conf"]
        best_conf = max(conf_used, key=["low", "medium", "high"].index)
        ordered = uses + [m for m in f["mentions"] if m not in uses]
        evidence = [m["evidence"] for m in ordered[:3]]
        flags, str_claim = [], None
        sev = tier_base(e["tier"])
        if not uses:
            sev = "info"
            flags = ["FALSE_POSITIVE_AVOIDED"]
            if not kinds["criticism"]:
                flags.append("STUDIED_NOT_USED" if kinds["studied"] else "DATA_ONLY_MENTION")
        else:
            if ambiguous:
                flags.append("MULTIPLE_DB_CANDIDATES" if multi else "HOMONYM_VERIFY_ID")
            if best_conf == "low":
                flags.append("LOW_CONFIDENCE")
                sev = SEVERITY_ORDER[max(2, SEVERITY_ORDER.index(sev) - 1)]
            if kinds["criticism"] or kinds["acknowledged_use"]:
                flags.append("ACKNOWLEDGED_BY_AUTHORS")
            if e["tier"] == "CRITICAL_NO_STOCK" and claims:
                used_k = [m["k"] for m in uses]
                local = [c for c in claims if any(abs(c - k) <= 2 for k in used_k)]
                chosen = local[:1] or [c for c in claims if STR_GENERIC.search(sentences[c][0])][:1]
                if chosen:
                    str_claim = {"sentence": sentences[chosen[0]][0][:700], "scope": "local" if local else "paper_wide"}
                    flags.append("IMPOSSIBLE_STR_CLAIM")
                    sev = "critical" if (local and not ambiguous and best_conf == "high") else "high"
            flags.append(e["tier"])
        derived = sorted({m["derived"] for m in f["mentions"] if m["derived"]})
        out.append({
            "cell_line": e["name"], "ac": e["ac"], "tier": e["tier"], "iclac_id": e["iclac_id"],
            "candidates": [{"ac": x["ac"], "name": x["name"], "tier": x["tier"]} for x in ents] if len(ents) > 1 else [],
            "severity": sev, "confidence": best_conf, "flags": flags, "needs_verification": ambiguous and bool(uses),
            "evidence_types": sorted(set(f["evt"])), "mentions": len(f["mentions"]), "evidence": evidence,
            "mention_kinds": dict(kinds), "derived_names": derived[:5],
            "acknowledged": bool(uses) and bool(kinds["criticism"] or kinds["acknowledged_use"]),
            "str_claim": str_claim, "cellosaurus_status": e["cellosaurus_status"],
            "via_parent_line": e["via_parent_line"], "cellosaurus_evidence": e["cellosaurus_evidence"],
            "evidence_pubmed": e["evidence_pubmed"], "authentic_stock": e["authentic_stock"],
            "catalogue": [c for c in e["catalogue"] if not c["discontinued"]][:6],
            "shared_with_other_lines": outside[:3] if ambiguous else [],
        })
    solo = {f["ac"] for f in out if not f["candidates"]}
    out = [f for f in out if not f["candidates"] or not any(c["ac"] in solo for c in f["candidates"])]
    out.sort(key=lambda x: -SEVERITY_ORDER.index(x["severity"]))
    stats = {"sentences": len(sentences), "str_claims": len(claims), "engine": ENGINE_VERSION,
             "candidates_rejected": dict(rejected), "mention_kinds": dict(kinds_total),
             "literature_search_blocks": len(block_lit), "wet_lab_methods": wet_paper,
             "reject_examples": {k: v for k, v in reject_examples.items()}}
    return out, stats


def max_sev(findings):
    return max((f["severity"] for f in findings), key=SEVERITY_ORDER.index, default="none")
