import io
import json
from pathlib import Path
import runpy
import unittest
from unittest.mock import patch

from cloud import github_oidc


class ClusterAccessTest(unittest.TestCase):
    @patch.dict("os.environ", KUBE_NAMESPACE="recipehub-hw8",
                KUBE_SERVER="https://192.0.2.1:6443", KUBE_CA_B64="Y2E=")
    def test_config_uses_ca_and_exec_only(self):
        config = github_oidc.config()
        self.assertEqual(config["clusters"][0]["cluster"]["certificate-authority-data"], "Y2E=")
        user = config["users"][0]["user"]
        self.assertEqual(set(user), {"exec"})
        self.assertEqual(user["exec"]["interactiveMode"], "Never")

    @patch.dict("os.environ", KUBE_NAMESPACE="kube-system",
                KUBE_SERVER="https://192.0.2.1:6443", KUBE_CA_B64="Y2E=")
    def test_unrelated_namespace_is_rejected(self):
        with self.assertRaises(ValueError):
            github_oidc.config()

    @patch.dict("os.environ", ACTIONS_ID_TOKEN_REQUEST_URL="https://example.test/oidc?job=1",
                ACTIONS_ID_TOKEN_REQUEST_TOKEN="mock-request")
    @patch("cloud.github_oidc.urlopen")
    def test_oidc_audience(self, request):
        request.return_value = io.BytesIO(b'{"value":"mock-identity"}')
        result = github_oidc.credential()
        self.assertEqual(request.call_args.args[0].full_url,
                         "https://example.test/oidc?job=1&audience=recipehub-hw8-k3s")
        self.assertEqual(result["status"]["token"], "mock-identity")
        self.assertIn("expirationTimestamp", result["status"])


@patch.dict("os.environ", YC_REGISTRY_ID="test-registry")
@patch("urllib.request.build_opener")
class RegistryAccessTest(unittest.TestCase):
    @staticmethod
    def run_provider(image):
        with patch("sys.stdin", io.StringIO(json.dumps({"image": image}))), \
                patch("sys.stdout", new_callable=io.StringIO) as reply:
            runpy.run_path(str(Path(__file__).parent / "cloud/yc-pull.py"), run_name="__main__")
            return json.loads(reply.getvalue())

    def test_only_project_images_get_credentials(self, opener):
        for image in ("cr.yandex/another/recipehub-gateway", "cr.yandex/test-registry/other"):
            with self.assertRaises(ValueError):
                self.run_provider(image)
        opener.assert_not_called()

    def test_cache_expires_before_the_iam_token(self, opener):
        opener.return_value.open.return_value = io.BytesIO(
            b'{"expires_in":120,"access_token":"mock-iam"}'
        )
        result = self.run_provider("cr.yandex/test-registry/recipehub-gateway:abc")
        self.assertEqual(result["cacheDuration"], "60s")
        self.assertEqual(result["auth"], {
            "cr.yandex/test-registry": {"username": "iam", "password": "mock-iam"}
        })
