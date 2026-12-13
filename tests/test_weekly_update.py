"""Offline tests for scripts/weekly_update.py (network mocked).
Run: .venv/bin/python -m unittest discover -s tests -v"""
import copy
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import audit_preprints as ap  # noqa: E402
import weekly_update as W  # noqa: E402

MATCHER = ap.Matcher(ap.load_db())
BASE = json.loads(ap.REPORTS_PATH.read_text(encoding="utf-8"))


def rec(id_, text, doc_type="journal_article", status="ok"):
    return {"id": id_, "ft_id": id_, "source": "MED", "doc_type": doc_type, "doi": f"10.1/{id_}", "pmid": id_,
            "pmcid": None, "title": f"Paper {id_}", "date": "2026-12-10", "server": "Some Journal",
            "license": None, "selection": "weekly:2026-12-14", "status": status,
            "blocks": [{"section": "Methods", "text": text, "kind": "p"}], "whole_text_hits": {}}


USES = "SMMC-7721 cells were purchased from the Cell Bank of the Chinese Academy of Sciences (Shanghai, China)."
CLEAN = "HeLa cells were cultured in DMEM with 10% fetal bovine serum."


class Weekly(unittest.TestCase):
    def test_flagged_paper_is_kept_clean_paper_is_not(self):
        r = W.flagged_report(rec("900001", USES), MATCHER)
        self.assertIsNotNone(r)
        self.assertEqual(r["selection"], "weekly:2026-12-14")
        self.assertEqual(r["dataset"], "weekly")
        self.assertIsNone(r["server"])
        self.assertIsNone(W.flagged_report(rec("900002", CLEAN), MATCHER))
        self.assertIsNone(W.flagged_report(rec("900003", USES, status="no_methods_section"), MATCHER))

    def test_excluded_ids_cover_ledger_false_positives_and_tuning(self):
        data = copy.deepcopy(BASE)
        skip = W.excluded_ids(data)
        self.assertTrue(all(r["europepmc_id"] in skip for r in data["reports"] if r.get("europepmc_id")))
        for x in (data["meta"].get("human_review") or {}).get("excluded_false_positives", []):
            self.assertIn(x["id"], skip)
        if W.TUNING_IDS_PATH.exists():
            self.assertIn(json.loads(W.TUNING_IDS_PATH.read_text())["ids"][0], skip)

    def test_merge_keeps_statistics_and_logs_the_run(self):
        data = copy.deepcopy(BASE)
        frozen = {k: copy.deepcopy(data["meta"].get(k)) for k in ("scan", "honesty", "concept_stats", "generated_at")}
        new = W.flagged_report(rec("900001", USES), MATCHER)
        out = W.merge(data, [new], {"ran_at": "2026-12-14T06:00:00+00:00", "papers_added": 1})
        for k, v in frozen.items():
            self.assertEqual(out["meta"].get(k), v, k)
        self.assertEqual(len(out["reports"]), len(BASE["reports"]) + 1)
        self.assertEqual(out["meta"]["weekly_updates"]["last_run"], "2026-12-14T06:00:00+00:00")
        sev = [r["severity"] for r in out["reports"]]
        self.assertEqual(sev[-1], "none")  # clean examples stay last
        self.assertNotIn("none", sev[: len(sev) - sev.count("none")])

    def test_main_end_to_end_with_mocked_network(self):
        hits = [{"id": "900001", "source": "MED", "pmid": "900001", "doi": "10.1/900001", "title": "A",
                 "firstPublicationDate": "2026-12-10", "journalTitle": "J"},
                {"id": BASE["reports"][0]["europepmc_id"], "source": "MED", "title": "already in the ledger"}]
        fetched = {"900001": rec("900001", USES)}
        written = {}
        with mock.patch.object(ap, "epmc_search", side_effect=[hits, []]), \
                mock.patch.object(W, "fetch", side_effect=lambda m, _m: fetched[m["id"]]), \
                mock.patch.object(ap, "REPORTS_PATH") as path:
            path.read_text.return_value = json.dumps(BASE)
            path.write_text.side_effect = lambda s, encoding=None: written.setdefault("s", s)
            self.assertEqual(W.main(["--no-openalex"]), 0)
        out = json.loads(written["s"])
        self.assertEqual(out["meta"]["weekly_updates"]["runs"][-1]["papers_read"], 1)
        self.assertEqual(out["meta"]["weekly_updates"]["runs"][-1]["added_ids"], [W.ap.slug(fetched["900001"])])


if __name__ == "__main__":
    unittest.main()
