import unittest
import numpy as np
from scipy.sparse import csr_matrix
from run import bootstrap, clean, metrics, niche_gate, npmi, stability, summarize_niches


class BenchmarkTests(unittest.TestCase):
    def test_identifier_masking(self):
        self.assertEqual(clean("A https://github.com/x/y. 10.1234/abcd 2401.12345v2 <b>CT</b>"), "a ct")

    def test_no_credit_for_zero_similarity(self):
        self.assertEqual(metrics(np.array([0., 0.]), {0}), {"recall10": 0, "hit10": 0, "mrr": 0})

    def test_multi_positive_recall(self):
        m = metrics(np.arange(12, 0, -1), {0, 11})
        self.assertEqual(m["recall10"], .5)
        self.assertEqual(m["mrr"], 1)

    def test_npmi_anticorrelation_and_identical_terms(self):
        x = csr_matrix([[1, 1, 0], [1, 1, 0], [0, 0, 1], [0, 0, 1]])
        self.assertAlmostEqual(npmi([[0, 1]], x)[0], 1)
        self.assertEqual(npmi([[0, 2]], x)[0], -1)

    def test_topic_permutation(self):
        self.assertEqual(stability([[1,2], [3,4]], [[3,4], [1,2]]), 1)

    def test_paired_bootstrap_constant(self):
        self.assertEqual(bootstrap([.2]*4)["ci95"], [.2,.2])

    def test_legacy_export_retains_independent_evidence_gates(self):
        f=[{"id":str(i), "date":d, "data":["shared"], "hasDataSentence":True, "logic":True, "code":["repo"]} for i,d in enumerate(["2022-01-01", "2023-01-01", "2024-01-01"])]
        f[0]["data"] = []
        f[1]["code"] = f[2]["code"] = []
        self.assertTrue(niche_gate([0,1,2], f, 100)["ready"])
        for p in f:
            p["data"]=[]
        self.assertFalse(niche_gate([0,1,2], f, 100)["ready"])

    def cohort(self):
        return [{"id": str(i), "date": f"{2021 + i}-01-01", "data": ["shared"],
                 "logicProblems": ["labels"], "code": ["repo"] if i == 1 else []}
                for i in range(3)]

    def test_logic_is_bound_to_the_selected_problem(self):
        f = self.cohort()
        f[0]["logicProblems"] = ["shift"]
        f[2]["logicProblems"] = []
        members = [0, 1, 2]
        result = summarize_niches({"segmentation:labels:brain": members}, f + [{}] * 30, "rules")
        self.assertEqual(result["candidates"][0]["logicPapers"], 1)
        self.assertFalse(result["passAll"])
        self.assertFalse(niche_gate(members, f, 100)["ready"])
        f[2]["logicProblems"] = ["shift"]
        self.assertTrue(niche_gate(members, f, 100)["ready"])
        self.assertFalse(niche_gate(members, f, 100, "labels")["ready"])

    def test_code_and_longitudinal_data_must_share_a_paper(self):
        f = self.cohort()
        f[1]["data"] = ["unrelated"]
        result = summarize_niches({0: [0, 1, 2]}, f + [{}] * 30, "nmf7")
        self.assertFalse(result["candidates"][0]["linkedCode"])
        self.assertEqual(result["passAll"], 0)
        self.assertEqual(result["leaveOneGateOut"], {"history": 0, "logic": 0, "data": 1, "code": 1})

    def test_later_linked_dataset_precedes_longer_disjoint_history(self):
        f = self.cohort()
        f[1]["data"] = ["unrelated", "linked"]
        f[2]["data"].append("linked")
        candidate = niche_gate([2, 0, 1], f, 100, "labels")
        self.assertEqual(candidate["dataSpanDays"], 365)
        self.assertTrue(candidate["ready"])
        f[1]["date"] = "2022-01-02"
        candidate = niche_gate([2, 0, 1], f, 100, "labels")
        self.assertEqual(candidate["dataSpanDays"], 730)
        self.assertFalse(candidate["ready"])


if __name__ == "__main__":
    unittest.main()
