"""Offline tests for the detector. Run: .venv/bin/python -m unittest discover -s tests -v
Synthetic sentences only: no network, no raw data."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import audit_preprints as ap  # noqa: E402

MATCHER = ap.Matcher(ap.load_db())


def run(*paras):
    blocks = [{"section": "Methods", "text": t, "kind": "p"} for t in paras]
    f, _ = ap.analyse_blocks(blocks, MATCHER)
    return {x["cell_line"]: x for x in f}


class Detector(unittest.TestCase):
    def test_table1_line_used(self):
        r = run("L-02 cells were cultured in DMEM with 10% FBS.")
        self.assertEqual(r["L-02"]["tier"], "CRITICAL_NO_STOCK")
        self.assertEqual(r["L-02"]["severity"], "high")

    def test_separator_and_synonym_variants(self):
        for txt in ("HL-7702 cells were cultured.", "HL7702 cells were grown.", "The L02 cell line was used."):
            self.assertIn("L-02", run(txt), txt)

    def test_table2_line_has_stock(self):
        r = run("BT-20 cells were purchased from ATCC.")
        self.assertEqual(r["BT-20"]["tier"], "ACTIONABLE_REPLACEMENT")
        self.assertEqual(r["BT-20"]["authentic_stock"][0]["id"], "HTB-19")

    def test_impossible_str_claim_local(self):
        r = run("SMMC-7721 cells were obtained from the cell bank. All cell lines were authenticated by STR profiling.")
        x = r["SMMC-7721"]
        self.assertIn("IMPOSSIBLE_STR_CLAIM", x["flags"])
        self.assertEqual(x["severity"], "critical")

    def test_no_str_claim_when_not_authenticated(self):
        r = run("SMMC-7721 cells were cultured. The cell lines were not authenticated.")
        self.assertNotIn("IMPOSSIBLE_STR_CLAIM", r["SMMC-7721"]["flags"])

    def test_paper_criticising_line_is_not_flagged_as_use(self):
        r = run("We did not use L-02 because it was shown to be misidentified (HeLa derivative).")
        self.assertEqual(r["L-02"]["severity"], "info")
        self.assertIn("FALSE_POSITIVE_AVOIDED", r["L-02"]["flags"])

    def test_clean_contamination_wording_is_not_criticism(self):
        r = run("L-02 cells were cultured and tested negative for mycoplasma contamination.")
        self.assertEqual(r["L-02"]["severity"], "high")

    def test_short_name_needs_case_and_cell_context(self):
        self.assertNotIn("KB", run("The kb value was computed for each sample."))
        self.assertNotIn("KB", run("The KB of data was stored on disk."))
        self.assertIn("KB", run("KB cells were cultured in MEM."))
        self.assertNotIn("KB", run("kb cells were cultured in MEM."))

    def test_no_match_inside_longer_word(self):
        self.assertEqual(run("Samples were analysed with the HeLaScribe kit."), {})

    def test_homonym_is_marked_for_verification(self):
        hom = MATCHER.entries["CVCL_6926"]
        r = run(f"{hom['name']} cells were cultured.")
        self.assertTrue(r[hom["name"]]["needs_verification"])
        self.assertIn("HOMONYM_VERIFY_ID", r[hom["name"]]["flags"])


class Extraction(unittest.TestCase):
    def test_methods_only(self):
        import xml.etree.ElementTree as ET
        xml = ("<article><body>"
               "<sec sec-type='intro'><title>Introduction</title><p>L-02 is a misidentified line.</p></sec>"
               "<sec sec-type='methods'><title>Methods</title><sec><title>Cell culture</title>"
               "<p>HEK293 cells were cultured.</p></sec></sec>"
               "<sec sec-type='discussion'><title>Discussion</title><p>BT-20 was discussed.</p></sec>"
               "</body></article>")
        blocks, status = ap.extract_methods(ET.fromstring(xml))
        self.assertEqual(status, "ok")
        self.assertEqual([b["text"] for b in blocks], ["HEK293 cells were cultured."])

    def test_no_methods_section_reported(self):
        import xml.etree.ElementTree as ET
        _, status = ap.extract_methods(ET.fromstring("<article><body><sec><title>Results</title><p>x</p></sec></body></article>"))
        self.assertEqual(status, "no_methods_section")

    def test_invalid_inputs_give_4xx(self):
        for kw in ({"doi": "not-a-doi"}, {"pmid": "abc"}):
            with self.assertRaises(ap.ApiError) as c:
                ap.resolve_record(**kw)
            self.assertEqual(c.exception.status, 400)


if __name__ == "__main__":
    unittest.main()
