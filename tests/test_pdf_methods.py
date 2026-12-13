"""Methods extraction from PDF text (scripts/audit_preprints.py). The same cases run against the browser copy
(lib/pdf-methods.ts) in lib/pdf-methods.test.ts, from tests/fixtures/pdf_methods_cases.json. No network."""
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import audit_preprints as ap  # noqa: E402

CASES = json.loads((ROOT / "tests" / "fixtures" / "pdf_methods_cases.json").read_text())["cases"]


class SharedCases(unittest.TestCase):
    def test_shared_cases(self):
        for c in CASES:
            self.assertEqual([b["text"] for b in ap.methods_from_text(c["text"])], c["expected"], c["name"])


class LineNumbers(unittest.TestCase):
    def test_short_texts_are_never_touched(self):
        t = "Methods\n12 cells\n13 more\nResults"
        self.assertEqual(ap.strip_line_numbers(t), t)

    def test_random_numbers_are_not_line_numbers(self):
        lines = [f"value {n}" for n in (5, 90, 3, 47, 12, 300, 8, 61, 2, 77) * 3]
        t = "\n".join(lines)
        self.assertEqual(ap.strip_line_numbers(t), t)

    def test_numbering_restarting_on_each_page(self):
        lines = [f"{i} line text" for i in range(1, 16)] + [f"{i} line text" for i in range(1, 16)]
        self.assertTrue(all(l == "line text" for l in ap.strip_line_numbers("\n".join(lines)).split("\n")))


if __name__ == "__main__":
    unittest.main()
