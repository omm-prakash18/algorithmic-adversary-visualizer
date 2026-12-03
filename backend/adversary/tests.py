import json
import os
from unittest import mock

from django.test import TestCase
from django.urls import reverse

from .models import AdversaryAnalysis, CachedAdversaryResult
from .views import INJECTION_RE

BST_CODE = "Node* insert(Node* root, int v) { root->left = new Node(v); return root; }"


class FakeChain:
    def __init__(self, result):
        self.result = result
        self.calls = 0

    def invoke(self, _inputs):
        self.calls += 1
        return self.result


def _no_rag():
    raise RuntimeError("rag disabled in tests")


@mock.patch("visualizer.rag_engine.get_rag_engine", side_effect=_no_rag)
class AdversaryCacheTests(TestCase):
    url = reverse("adversary-attack")

    def post(self, **payload):
        return self.client.post(self.url, data=json.dumps(payload), content_type="application/json")

    def test_cache_is_scoped_per_problem_type(self, _rag):
        """Regression: caching looked up only code_hash, so a second problem type
        overwrote the first and a third request raised MultipleObjectsReturned
        (silently swallowed), leaving the cache inconsistent."""
        chain = FakeChain({"adversary_feedback": "flaw", "vulnerability_categories": ["x"]})
        with mock.patch.dict(os.environ, {"OPENAI_API_KEY": "sk-test-key", "GOOGLE_API_KEY": ""}), \
                mock.patch("adversary.views._get_cached_chain", return_value=chain):
            self.assertEqual(self.post(user_code=BST_CODE, problem_type="BST").status_code, 200)
            self.assertEqual(self.post(user_code=BST_CODE, problem_type="Heap").status_code, 200)
            self.assertEqual(
                CachedAdversaryResult.objects.filter(problem_type__in=["BST", "Heap"]).count(), 2
            )
            # Both are now cache hits — the LLM is not called again.
            self.post(user_code=BST_CODE, problem_type="BST")
            self.post(user_code=BST_CODE, problem_type="Heap")
            self.assertEqual(chain.calls, 2)
            # force_refresh updates the existing row instead of erroring.
            self.post(user_code=BST_CODE, problem_type="BST", force_refresh=True)
            self.assertEqual(CachedAdversaryResult.objects.count(), 2)

    def test_non_dict_llm_result_falls_back_to_heuristics(self, _rag):
        chain = FakeChain(["not", "a", "dict"])
        with mock.patch.dict(os.environ, {"OPENAI_API_KEY": "sk-test-key", "GOOGLE_API_KEY": ""}), \
                mock.patch("adversary.views._get_cached_chain", return_value=chain):
            res = self.post(user_code=BST_CODE, problem_type="BST")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["source"], "heuristic")


class AdversaryHeuristicTests(TestCase):
    url = reverse("adversary-attack")

    def setUp(self):
        patcher = mock.patch.dict(os.environ, {"OPENAI_API_KEY": "", "GOOGLE_API_KEY": ""})
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_heuristic_analysis_records_requested_problem_type(self):
        """Regression: heuristic results were always logged as 'General DSA'."""
        self.client.post(
            self.url,
            data=json.dumps({"user_code": BST_CODE, "problem_type": "BST"}),
            content_type="application/json",
        )
        rec = AdversaryAnalysis.objects.get()
        self.assertEqual(rec.problem_type, "BST")
        self.assertEqual(rec.source, "heuristic")

    def test_injection_detection_uses_word_boundaries(self):
        self.assertTrue(INJECTION_RE.search('system("ls")'))
        self.assertTrue(INJECTION_RE.search("std::system(cmd)"))
        self.assertTrue(INJECTION_RE.search("__asm { nop }"))
        self.assertFalse(INJECTION_RE.search("ecosystem(3)"))
        self.assertFalse(INJECTION_RE.search("myexec(1)"))
