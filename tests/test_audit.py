"""Offline regression tests for the detection engine (scripts/detector.py).
Run: .venv/bin/python -m unittest discover -s tests -v

Sentences are short paraphrases of patterns seen in the tuning set (Incident 1,
docs/INCIDENT_01_FAUX_POSITIFS.md). No network, no raw data. These tests are NOT the precision
measurement: precision comes from human labels on a held-out sample."""
import sys
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import audit_preprints as ap  # noqa: E402
import detector as D  # noqa: E402

DET = D.Detector(ap.load_db())


def run(*paras, kind="p"):
    blocks = [{"section": "Methods", "text": t, "kind": kind} for t in paras]
    f, _ = D.analyse_blocks(blocks, DET)
    return {x["cell_line"]: x for x in f}


def live(*paras, **kw):
    return {k: v for k, v in run(*paras, **kw).items() if v["severity"] != "info"}


class MustReject(unittest.TestCase):
    """Each sentence produced a false detection with engine v1."""
    CASES = [
        "Cells were cultured in DMEM/F12 supplemented with 5% horse serum (Gibco).",
        "RPE1 and HEK 293T cells were obtained from ATCC.",
        "Lentiviral particles were produced by transfecting human embryonic kidney (HEK) 293FT cells.",
        "HEK cells were transfected with the plasmid.",
        "Protein levels were determined by western blotting as previously described [19].",
        "Cells were harvested at 7 (T1), 14 (T2) and 21 (T3) days after seeding.",
        "Coverslips were from Paul Marienfeld GmbH & Co. and cells were cultured on them.",
        "Seeds were procured from S&W Seed Company (Longmont, CO, USA).",
        "A549 cells (ATCC CCL-185) were cultured in McCoy's 5A medium.",
        "Cells were processed for Mass Spectrometry (MS) analysis.",
        "Viability was counted with the Countess II FL Automated Cell Counter.",
        "Cell counts were obtained with a LUNA FL cell counter (Logos Biosystems).",
        "The RNA samples were sent for sequencing to BGI (Hong Kong).",
        "Transformation into E. coli MegaX DH10B T1 electrocompetent cells (Invitrogen).",
        "The CHO K1 cell line stably expressing the receptor was cultured in F-12 medium.",
        "KO cells were compared with parental cells, whereas overexpression (OE) cells were compared to CTRL cells.",
        "Cells were seeded in plates (A375 CTR, NRAS* and YAP* cell lines).",
        "Cells were treated with 10 uM DAPT (Tocris) to prevent proliferation.",
        "Anti-LC3B (D11) XP Rabbit mAb (Cell Signaling) was used.",
        "Organoids were transferred into EB3 medium with 50% Advanced DMEM/F-12.",
        "Murine KPP tumor cells (KP1, KP99 and B536) were treated with the inhibitor.",
        "Samples were acquired with laser lines at 355 nm, 407 nm and 561 nm.",
        "For HAP1 cells, data were obtained from representative experiments.",
        "In the special case R = R1 = R2, the prolate spheroid becomes a sphere.",
        "Cells were labelled by gene expression, ILC1 (TBX21, IFNG, CCL3).",
    ]

    def test_cases(self):
        for txt in self.CASES:
            with self.subTest(txt=txt):
                self.assertEqual(live(txt), {}, txt)


class MustAccept(unittest.TestCase):
    """Real uses of listed lines (tuning set patterns + brief demo lines)."""
    CASES = [
        ("HEK293T (ATCC) and SK-N-MC (ATCC) cells were cultured in DMEM.", "SK-N-MC"),
        ("African green monkey kidney MA104 cells (ATCC CRL-2378.1) were used.", "MA-104"),
        ("The human melanoma cell lines MDA-MB-435S and RPMI-7951 were obtained from the ATCC.", "MDA-MB-435S"),
        ("NSCLC (SW1573, Calu-1, A549, H23, H157 and H1792) cell lines were maintained in DMEM.", "NCI-H157"),
        ("A375 melanoma cells, and T24 and J82 bladder cancer cells were grown in MEM.", "J82"),
        ("U937 cells were maintained in RPMI-1640 supplemented with 10% FBS.", "U-937"),
        ("Human EwS cell lines MHH-ES-1 (RRID:CVCL_1411) and SK-N-MC (RRID: CVCL_0530) were provided.", "SK-N-MC"),
        ("L-02 cells were cultured in DMEM with 10% FBS.", "L-02"),
        ("HL-7702 cells were purchased from the Cell Bank of the Chinese Academy of Sciences.", "L-02"),
        ("SMMC‐7721 cells were obtained from the cell bank and cultured in RPMI-1640.", "SMMC-7721"),
        ("BT-20 cells were purchased from ATCC and cultured in MEM.", "BT-20"),
        ("KB cells were cultured in MEM with 10% FBS.", "KB"),
        ("Chang liver cells were maintained in DMEM.", "Chang Liver"),
    ]

    def test_cases(self):
        for txt, name in self.CASES:
            with self.subTest(txt=txt):
                self.assertIn(name, live(txt), txt)


class Rules(unittest.TestCase):
    def test_table1_tier(self):
        self.assertEqual(live("SMMC-7721 cells were cultured in RPMI-1640.")["SMMC-7721"]["tier"], "CRITICAL_NO_STOCK")

    def test_table2_has_stock(self):
        x = live("BT-20 cells were purchased from ATCC.")["BT-20"]
        self.assertEqual(x["tier"], "ACTIONABLE_REPLACEMENT")
        self.assertEqual(x["authentic_stock"][0]["id"], "HTB-19")

    def test_homonym_l02(self):
        x = live("L-02 cells were cultured in DMEM.")["L-02"]
        self.assertIn("HOMONYM_VERIFY_ID", x["flags"])
        self.assertTrue(x["needs_verification"])

    def test_rrid_resolves_homonym(self):
        x = live("L-02 (RRID:CVCL_6926) cells were cultured in DMEM.")["L-02"]
        self.assertNotIn("HOMONYM_VERIFY_ID", x["flags"])

    def test_rrid_to_other_line_suppresses_name(self):
        self.assertEqual(live("L-02 (RRID:CVCL_YD61) cells were cultured in DMEM."), {})

    def test_impossible_str_claim_local(self):
        x = live("SMMC-7721 cells were obtained from the cell bank. All cell lines were authenticated by STR profiling.")
        x = x["SMMC-7721"]
        self.assertIn("IMPOSSIBLE_STR_CLAIM", x["flags"])
        self.assertEqual(x["severity"], "critical")

    def test_no_str_claim_when_not_authenticated(self):
        x = live("SMMC-7721 cells were cultured in RPMI. The cell lines were not authenticated.")["SMMC-7721"]
        self.assertNotIn("IMPOSSIBLE_STR_CLAIM", x["flags"])

    def test_criticism_is_not_use(self):
        x = run("We did not use L-02 cells because they were shown to be misidentified (HeLa derivative).")["L-02"]
        self.assertEqual(x["severity"], "info")
        self.assertIn("FALSE_POSITIVE_AVOIDED", x["flags"])

    def test_mycoplasma_wording_is_not_criticism(self):
        x = live("SMMC-7721 cells were cultured and tested negative for mycoplasma contamination.")
        self.assertEqual(x["SMMC-7721"]["severity"], "high")

    def test_short_name_needs_exact_case(self):
        self.assertEqual(live("kb cells were cultured in MEM."), {})

    def test_key_resources_table_row(self):
        self.assertIn("SMMC-7721", live("Cell line | SMMC-7721 | Cell Bank of CAS | RRID:CVCL_0534", kind="table"))

    def test_rejections_are_explained(self):
        _, st = D.analyse_blocks([{"section": "M", "text": "Cells were grown in 5% horse serum.", "kind": "p"}], DET)
        self.assertTrue(st["candidates_rejected"])


class Extraction(unittest.TestCase):
    def test_methods_only(self):
        xml = ("<article><body>"
               "<sec sec-type='intro'><title>Introduction</title><p>L-02 cells are misidentified.</p></sec>"
               "<sec sec-type='methods'><title>Methods</title><sec><title>Cell culture</title>"
               "<p>HEK293 cells were cultured.</p></sec></sec>"
               "<sec sec-type='discussion'><title>Discussion</title><p>BT-20 cells.</p></sec>"
               "</body></article>")
        blocks, status = ap.extract_methods(ET.fromstring(xml))
        self.assertEqual(status, "ok")
        self.assertEqual([b["text"] for b in blocks], ["HEK293 cells were cultured."])

    def test_no_methods_section_reported(self):
        _, status = ap.extract_methods(ET.fromstring("<article><body><sec><title>Results</title><p>x</p></sec></body></article>"))
        self.assertEqual(status, "no_methods_section")

    def test_invalid_inputs_give_4xx(self):
        for kw in ({"doi": "not-a-doi"}, {"pmid": "abc"}):
            with self.assertRaises(ap.ApiError) as c:
                ap.resolve_record(**kw)
            self.assertEqual(c.exception.status, 400)


class OpenAlex(unittest.TestCase):
    """Citation exposure lookup, network replaced by a fake http_get."""

    def setUp(self):
        self.calls, self._orig = [], ap.http_get

    def tearDown(self):
        ap.http_get = self._orig

    def fake(self, answers):
        def http_get(url, params=None, **kw):
            self.calls.append(url)
            for key, ans in answers.items():
                if key in url:
                    if isinstance(ans, Exception):
                        raise ans
                    return ans
            raise ap.ApiError(404, "404 from api.openalex.org")
        ap.http_get = http_get

    def test_doi_hit(self):
        self.fake({"doi.org/10.1/abc": {"id": "https://openalex.org/W1", "cited_by_count": 7}})
        oa = ap.openalex_attention("DOI:10.1/ABC", "123")
        self.assertEqual((oa["status"], oa["cited_by_count"], oa["matched_by"]), ("ok", 7, "doi"))
        self.assertEqual(oa["label"], "bibliographic attention, not confirmed reuse")
        self.assertEqual(len(self.calls), 1)

    def test_falls_back_to_pmid_then_pmcid(self):
        self.fake({"pmcid:PMC9": {"id": "https://openalex.org/W2", "cited_by_count": 0}})
        oa = ap.openalex_attention("10.1/missing", "123", "9")
        self.assertEqual((oa["status"], oa["cited_by_count"], oa["matched_by"]), ("ok", 0, "pmcid"))
        self.assertEqual(len(self.calls), 3)

    def test_not_indexed_and_no_identifier(self):
        self.fake({})
        self.assertEqual(ap.openalex_attention("10.1/x")["status"], "not_indexed")
        self.assertEqual(ap.openalex_attention(None, "abc", None)["status"], "no_identifier")
        self.assertIsNone(ap.openalex_attention(None)["cited_by_count"])

    def test_outage_is_unavailable_not_zero(self):
        self.fake({"doi.org": ap.ApiError(502, "upstream unreachable")})
        oa = ap.openalex_attention("10.1/x", "123")
        self.assertEqual(oa["status"], "unavailable")
        self.assertIsNone(oa["cited_by_count"])

    def test_cache_reuses_ok_but_not_outages(self):
        cache = {}
        self.fake({"doi.org": ap.ApiError(502, "down")})
        ap.openalex_attention("10.1/x", cache=cache)
        self.fake({"doi.org": {"id": "W3", "cited_by_count": 4}})
        self.assertEqual(ap.openalex_attention("10.1/x", cache=cache)["cited_by_count"], 4)
        n = len(self.calls)
        ap.openalex_attention("10.1/x", cache=cache)
        self.assertEqual(len(self.calls), n)


class HumanReview(unittest.TestCase):
    """Publication filter: human labels decide what the public ledger shows, never the engine rules."""

    @staticmethod
    def rep(eid, tier="CRITICAL_NO_STOCK", sev="critical", flags=("IMPOSSIBLE_STR_CLAIM",)):
        f = {"cell_line": "L-02", "tier": tier, "severity": sev, "flags": [*flags, tier], "str_claim": {"x": 1}}
        return {"id": eid, "europepmc_id": eid, "severity": sev, "findings": [f]}

    def test_false_positive_not_published(self):
        out, log = ap.apply_human_review([self.rep("A")], {"A": {"use": "no", "str": "na", "sample_id": "1"}})
        self.assertEqual(out, [])
        self.assertEqual(log["excluded_false_positives"][0]["id"], "A")

    def test_str_flag_removed_and_severity_back_to_tier(self):
        out, log = ap.apply_human_review([self.rep("B")], {"B": {"use": "yes", "str": "no", "sample_id": "2"}})
        f = out[0]["findings"][0]
        self.assertNotIn("IMPOSSIBLE_STR_CLAIM", f["flags"])
        self.assertIsNone(f["str_claim"])
        self.assertEqual((f["severity"], out[0]["severity"]), ("high", "high"))
        self.assertEqual(len(log["str_flag_removed"]), 1)

    def test_unreviewed_and_confirmed_untouched(self):
        reps = [self.rep("C"), self.rep("D")]
        out, log = ap.apply_human_review(reps, {"D": {"use": "yes", "str": "yes", "sample_id": "3"}})
        self.assertEqual([r["severity"] for r in out], ["critical", "critical"])
        self.assertEqual(log["excluded_false_positives"] + log["str_flag_removed"], [])


if __name__ == "__main__":
    unittest.main()
