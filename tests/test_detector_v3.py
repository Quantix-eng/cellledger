"""Regression tests for detection engine v3 (scripts/detector_v3.py). No network, no raw data.

Every v2 case (tests/test_audit.py) must still hold. The v3 cases are sentences seen in the v2 held-out set
(methods_cache.jsonl), which became DESIGN data for v3: they are tests, never a measurement. The v3 precision
comes only from human labels on papers fetched after the v3 freeze (docs/ENGINE_V3.md).
Run: .venv/bin/python -m unittest discover -s tests -v
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import audit_preprints as ap  # noqa: E402
import detector_v3 as D  # noqa: E402
import test_audit as V2T  # noqa: E402

DET = D.Detector(ap.load_db())
CULTURE = "Cells were cultured in DMEM with 10% FBS at 37 °C in 5% CO2."  # a wet-lab Methods paragraph


def run(*paras, kind="p"):
    blocks = [{"section": "Methods", "text": t, "kind": kind} for t in paras]
    f, _ = D.analyse_blocks(blocks, DET)
    return {x["cell_line"]: x for x in f}


def live(*paras, **kw):
    return {k: v for k, v in run(*paras, **kw).items() if v["severity"] != "info"}


class V2CasesStillHold(unittest.TestCase):
    def test_reject(self):
        for txt in V2T.MustReject.CASES:
            with self.subTest(txt=txt):
                self.assertEqual(live(txt), {}, txt)

    def test_accept(self):
        for txt, name in V2T.MustAccept.CASES:
            with self.subTest(txt=txt):
                self.assertIn(name, live(txt), txt)


class SentenceSplit(unittest.TestCase):
    def test_abbreviations_do_not_split(self):
        s = D.split_sentences("L-02 cells (Cat. No. CL-0111; Procell Co., Ltd., Wuhan, China) were cultured. "
                              "Plates were from Sigma-Aldrich (St. Louis, MO, USA) as described by Li et al. (2020).")
        self.assertEqual(len(s), 2, s)

    def test_real_sentence_end_kept(self):
        self.assertEqual(len(D.split_sentences("Cells were from Procell Co., Ltd. Cells were then seeded.")), 2)


class NowAccepted(unittest.TestCase):
    """v2 missed these real uses (sentences from the v2 held-out set)."""
    CASES = [
        ("A panel of nine established AML cell lines was tested: KG-1, HL-60, Kasumi-1, OCI-AML2, OCI-AML5, THP-1, "
         "U-937, MV4-11, and MOLM-13. All the cell lines except for OCI-AML2, OCI-AML5, MOLM-13 were obtained from "
         "ATCC.", "U-937"),
        ("U87 human glioblastoma cells (AddexBio, catalog number: C0005002) were used.", "U-87MG ATCC"),
        ("Human epithelial type 2 (HEp-2) cells (CCL-23 ATCC) were seeded onto 35-mm glass-bottom dishes.", "HEp-2"),
        ("The normal human hepatic cell line LO2 and the HCC cell line HepG2 were purchased from Pricella "
         "Biotechnology (Wuhan, China).", "L-02"),
        ("MCF-7 cells were cultured in DMEM, while SW620, LO2, and A549 cell lines were cultured in RPMI1640 medium.",
         "L-02"),
        ("HepG2 cells were grown in DMEM supplemented with 10 % heat-inactivated fetal bovine serum (FBS), while L-02 "
         "cells were maintained in RPMI-1640 medium containing 10 % FBS.", "L-02"),
        ("U-87 MG (human glioblastoma) and C6 (rat glioblastoma) cell lines were procured from the National Centre "
         "for Cell Science.", "U-87MG ATCC"),
        ("L-02 cells (Cat. No. CL-0111; Procell Life Science & Technology Co., Ltd., Wuhan, China) were cultured.",
         "L-02"),
        ("HepG2/SMMC-7721 cells were cultured in DMEM.", "SMMC-7721"),
        ("C6 and U-87 MG cells were cultured as described earlier, and the medium was replaced with fresh medium.",
         "U-87MG ATCC"),
        ("To prepare viral stocks, we infected HEp-2 cells at a multiplicity of infection (MOI) of 0.01.", "HEp-2"),
    ]

    def test_cases(self):
        for txt, name in self.CASES:
            with self.subTest(txt=txt):
                self.assertIn(name, live(CULTURE, txt), txt)

    def test_derived_name_counts_as_parent(self):
        x = live(CULTURE, "SMMC-7721-shNC and SMMC-7721-shKDM5B cells were established by lentiviral transduction.")
        self.assertIn("SMMC-7721", x)
        self.assertIn("SMMC-7721-shNC", x["SMMC-7721"]["derived_names"])


class NotCounted(unittest.TestCase):
    """Named, but not used as experimental material: severity info, never counted."""

    def assert_info(self, flag, *paras):
        f = run(*paras)
        self.assertTrue(f, paras)
        for x in f.values():
            self.assertEqual(x["severity"], "info", x["cell_line"])
            self.assertIn(flag, x["flags"])

    def test_data_only(self):  # labelled false positive, v2 held-out sample 8
        self.assert_info("DATA_ONLY_MENTION", CULTURE, "Note “ACH-000075” or the U87 cell line is part of the DepMap "
                         "dataset, but it was withheld from training and used only for testing.")

    def test_cross_validation(self):  # labelled false positive, sample 13
        self.assert_info("DATA_ONLY_MENTION", "Generalisation was assessed by leave-one-out cross-validation (LOOCV) "
                         "over the five cell lines with the highest deviation from the mean (BT20, HCC1500, HCC2185, "
                         "MCF7, UACC3199), with the remaining cell lines used for training.")

    def test_meta_research_list(self):  # labelled false positive, sample 17
        self.assert_info("FALSE_POSITIVE_AVOIDED", "The search yielded a large number of cells from which the "
                         "following HeLa contaminated or HeLa derived cells were selected for further investigation: "
                         "QGY-7703 (also known as QGY7703 or QGY), BGC-823 (also known as BGC823), BEL-7402 (also "
                         "known as BEL7402), L-02 (also known as L02, LO2, HL-7702).")

    def test_literature_search_paragraph(self):
        self.assert_info("STUDIED_NOT_USED", "Search terms included BGC-823 cells and BEL-7402 cells in PubMed and "
                         "Web of Science.")


class StillRejected(unittest.TestCase):
    CASES = [
        "Following treatment, cells were incubated with acridine orange (AO; 0.1 μg mL 1) and propidium iodide "
        "(PI; 10 μg mL 1) prepared in phosphate-buffered saline.",
        "Cells were cultured in DMEM/F12 supplemented with 10% FBS.",
        "Murine KPP tumor cells (KP1, KP99, B536, and B547) were treated with MRTX1133 (100 nM).",
        "Fertilised Bovan Brown eggs (Henry Stewart Co., Ltd., Fakenham, UK) were incubated at 37 °C.",
    ]

    def test_cases(self):
        for txt in self.CASES:
            with self.subTest(txt=txt):
                self.assertEqual(live(CULTURE, txt), {}, txt)


class Acknowledged(unittest.TestCase):
    def test_use_with_criticism_is_a_use(self):  # user decision 2026-12-13
        x = live("Although SMMC-7721 is known to be a HeLa derivative (ICLAC), SMMC-7721 cells were used here as a "
                 "model and cultured in DMEM.")["SMMC-7721"]
        self.assertIn("ACKNOWLEDGED_BY_AUTHORS", x["flags"])
        self.assertEqual(x["severity"], "high")


class StrClaim(unittest.TestCase):
    USE = "SMMC-7721 cells were obtained from the cell bank and cultured in DMEM."

    def flags(self, claim):
        return live(self.USE, claim)["SMMC-7721"]["flags"]

    def test_explicit_str_claim(self):
        self.assertIn("IMPOSSIBLE_STR_CLAIM", self.flags("All cell lines were authenticated by STR profiling."))

    def test_no_flag(self):
        for claim in [
            "STR profiling could not be performed because no reference profile exists.",
            "Authentication by STR profiling was not available for this line.",
            "The cells were authenticated by morphology.",
            "STR analysis revealed that SMMC-7721 is a HeLa derivative.",
            "A validated STR reference profile does not exist for these cells.",  # labelled STR false positive
            "Mycoplasma contamination was tested monthly.",
        ]:
            with self.subTest(claim=claim):
                self.assertNotIn("IMPOSSIBLE_STR_CLAIM", self.flags(claim))


if __name__ == "__main__":
    unittest.main()
