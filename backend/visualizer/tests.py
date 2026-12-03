import json
import os
from unittest import mock

from django.conf import settings
from django.test import TestCase
from django.urls import reverse

from .llm_factory import chain_cache_key
from .views import extract_test_data

DEFAULT_FRONTEND_CODE = """#include <iostream>
#include <vector>
int main() {
    std::vector<int> inputs = {10, 5, 15, 3, 7};
    Node* root = NULL;
    for (int x : inputs) { root = insert(root, x); }
    return 0;
}"""


class OfflineTestCase(TestCase):
    """Run without real API keys so tests never hit the network, even when the
    developer has OPENAI_API_KEY set in backend/.env."""

    def setUp(self):
        patcher = mock.patch.dict(os.environ, {"OPENAI_API_KEY": "", "GOOGLE_API_KEY": ""})
        patcher.start()
        self.addCleanup(patcher.stop)


class ApiIntegrationTests(OfflineTestCase):
    def test_api_root(self):
        """Verify the root API endpoint returns 200 and correct metadata."""
        response = self.client.get('/api/v1/')
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data['status'], 'online')
        self.assertIn('endpoints', data)

    def test_health_check(self):
        """Verify the health check endpoint."""
        response = self.client.get(reverse('health-check'))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['status'], 'healthy')

    def test_visualizer_fallback(self):
        """Verify visualizer falls back to local simulation when AI fails/missing."""
        url = reverse('generate-steps')
        payload = {"user_code": "int x = 10; int y = 5;"}
        response = self.client.post(url, data=json.dumps(payload), content_type='application/json')
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data['source'], 'fallback_local')
        self.assertIn('steps', data)

    def test_adversary_fallback(self):
        """Verify adversary falls back to heuristics when AI fails/missing."""
        url = reverse('adversary-attack')
        payload = {"user_code": "void foo() { int* p = new int; }"}
        response = self.client.post(url, data=json.dumps(payload), content_type='application/json')
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data['source'], 'heuristic')
        self.assertIn('memory_leak', data['vulnerability_categories'])

    @mock.patch("sandbox.views.subprocess.run", side_effect=FileNotFoundError("g++"))
    def test_sandbox_mock(self, _run):
        """Verify sandbox uses mock success when g++ is missing."""
        url = reverse('code-execute')
        payload = {"user_code": "int main() { return 0; }"}
        response = self.client.post(url, data=json.dumps(payload), content_type='application/json')
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn(data['status'], ['mock_success', 'success'])


class SettingsRegressionTests(TestCase):
    def test_plain_http_is_not_redirected_by_default(self):
        """Regression: with DEBUG unset, SECURE_SSL_REDIRECT=True made every API
        call (and every test) return 301 → https://, so the app could not run
        locally and the whole original suite failed."""
        self.assertFalse(getattr(settings, "SECURE_SSL_REDIRECT", False))
        self.assertEqual(self.client.get('/api/v1/health/').status_code, 200)


class FallbackDataExtractionTests(TestCase):
    def test_uses_initializer_list_and_ignores_return_code(self):
        """Regression: `return 0;` used to add a bogus 0 node to the tree."""
        self.assertEqual(extract_test_data(DEFAULT_FRONTEND_CODE), [10, 5, 15, 3, 7])

    def test_keeps_negative_numbers(self):
        self.assertEqual(extract_test_data("int a[] = {4, -2, 9};"), [4, -2, 9])

    def test_ignores_digits_inside_identifiers_and_includes(self):
        code = "#include <cstdint>\nint32_t arr2 = 8; int x = 3; // 99\nreturn 0;"
        self.assertEqual(extract_test_data(code), [8, 3])

    def test_default_when_no_numbers(self):
        self.assertEqual(extract_test_data("int main() { foo(); }"), [10, 5, 15, 3, 7])

    def test_limit(self):
        self.assertEqual(len(extract_test_data("v = {" + ",".join(map(str, range(30))) + "};")), 10)


class FallbackSimulationTests(OfflineTestCase):
    def test_default_program_builds_five_node_bst(self):
        res = self.client.post(
            reverse('generate-steps'),
            data=json.dumps({"user_code": DEFAULT_FRONTEND_CODE}),
            content_type='application/json',
        )
        steps = res.json()["steps"]
        created = [s["node"]["value"] for s in steps if "node" in s]
        self.assertEqual(created, [10, 5, 15, 3, 7])
        self.assertEqual([s["step"] for s in steps], list(range(1, len(steps) + 1)))

    def test_malformed_llm_steps_fall_back_instead_of_being_cached(self):
        class BadChain:
            def invoke(self, _):
                return {"steps": "oops"}

        with mock.patch.dict(os.environ, {"OPENAI_API_KEY": "sk-test-key"}), \
                mock.patch("visualizer.views._get_cached_chain", return_value=BadChain()), \
                mock.patch("visualizer.views.get_rag_engine", side_effect=RuntimeError("off")):
            res = self.client.post(
                reverse('generate-steps'),
                data=json.dumps({"user_code": DEFAULT_FRONTEND_CODE}),
                content_type='application/json',
            )
        self.assertEqual(res.json()["source"], "fallback_local")
        from .models import CachedVisualization
        self.assertEqual(CachedVisualization.objects.count(), 0)


class ChainCacheKeyTests(TestCase):
    def test_keys_sharing_a_prefix_do_not_collide(self):
        """Regression: chains were cached by api_key[:10] ('sk-proj-ab'), so a
        rotated key silently reused the old chain."""
        a = chain_cache_key("sk-proj-abAAAAAAAAAA", "visualizer")
        b = chain_cache_key("sk-proj-abBBBBBBBBBB", "visualizer")
        self.assertNotEqual(a, b)
        self.assertNotIn("sk-proj", a)
