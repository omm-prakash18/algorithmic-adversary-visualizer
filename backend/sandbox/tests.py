import json
from unittest import mock

from django.test import TestCase
from django.urls import reverse

from .models import ExecutionRecord
from .serializers import CodeExecutionRequestSerializer

SAFE_CODE = "int main() { return 0; }"


def _no_compiler(*args, **kwargs):
    raise FileNotFoundError("g++")


@mock.patch("sandbox.views.subprocess.run", side_effect=_no_compiler)
class SandboxExecutionTests(TestCase):
    url = reverse("code-execute")

    def post(self, payload):
        return self.client.post(self.url, data=json.dumps(payload), content_type="application/json")

    def test_blank_stdin_is_accepted(self, _run):
        """Regression: stdin_input="" used to fail validation with HTTP 400."""
        res = self.post({"user_code": SAFE_CODE, "stdin_input": ""})
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(res.json()["status"], "mock_success")

    def test_dangerous_call_is_blocked_and_audited(self, _run):
        res = self.post({"user_code": 'int main() { system("rm -rf /"); return 0; }'})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["status"], "security_blocked")
        self.assertTrue(ExecutionRecord.objects.filter(status="security_blocked").exists())


class SecurityPatternTests(TestCase):
    def is_blocked(self, code):
        s = CodeExecutionRequestSerializer(data={"user_code": code})
        return not s.is_valid()

    def test_real_exploits_are_blocked(self):
        for code in [
            'int main() { system("ls"); }',
            'int main() { std::system("ls"); }',
            'int main() { execvp("sh", 0); }',
            "int main() { fork(); return 0; }",
            'int main() { popen("ls", "r"); }',
            'int main() { remove("a.txt"); }',
        ]:
            with self.subTest(code=code):
                self.assertTrue(self.is_blocked(code))

    def test_identifiers_containing_keywords_are_allowed(self):
        """Regression: `ecosystem(` / `myexec(` / `prefork(` were flagged as exploits."""
        for code in [
            "int ecosystem(int x) { return x; } int main() { return ecosystem(1); }",
            "void myexec(int x) {} int main() { myexec(1); return 0; }",
            "void prefork() {} int main() { prefork(); return 0; }",
            "int main() { std::vector<int> v{1}; v.erase(std::remove(v.begin(), v.end(), 1), v.end()); }",
        ]:
            with self.subTest(code=code):
                self.assertFalse(self.is_blocked(code))
