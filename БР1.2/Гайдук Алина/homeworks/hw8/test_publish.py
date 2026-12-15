from pathlib import Path
import unittest
from unittest.mock import patch

from publish import publish


SHA = "a" * 40
DIGEST = "sha256:" + "b" * 64
REGISTRY = "crp" + "0" * 17
IMAGES = Path("images")


@patch("publish.docker")
class PublishTest(unittest.TestCase):
    def test_only_selected_image_is_pushed_and_pinned(self, docker):
        repository = f"cr.yandex/{REGISTRY}/recipehub-gateway"
        reference = f"{repository}@{DIGEST}"
        docker.side_effect = ["", SHA, "", f"{SHA}: digest: {DIGEST} size: 1431", "", SHA]
        result = publish(IMAGES, ["gateway"], SHA, REGISTRY)
        docker.assert_any_call("load", "--input", IMAGES / "recipehub-gateway.tar")
        docker.assert_any_call("push", "--platform", "linux/amd64", f"{repository}:{SHA}")
        docker.assert_any_call("pull", "--quiet", "--platform", "linux/amd64", reference)
        self.assertEqual(docker.call_args.args[-1], reference)
        self.assertEqual(result, {"services": {"gateway": {"image": reference}}})

    def test_one_wrong_revision_stops_all_pushes(self, docker):
        docker.side_effect = ["", SHA, "", "wrong-revision"]
        with self.assertRaisesRegex(ValueError, "Unexpected revision"):
            publish(IMAGES, ["gateway", "blog-service"], SHA, REGISTRY)
        self.assertNotIn("push", [invocation.args[0] for invocation in docker.call_args_list])

    def test_missing_digest_stops_release(self, docker):
        docker.side_effect = ["", SHA, "", "pushed"]
        with self.assertRaisesRegex(RuntimeError, "No registry digest"):
            publish(IMAGES, ["gateway"], SHA, REGISTRY)

    def test_pulled_revision_must_match(self, docker):
        docker.side_effect = ["", SHA, "", f"digest: {DIGEST}", "", "wrong-revision"]
        with self.assertRaisesRegex(ValueError, "Unexpected revision"):
            publish(IMAGES, ["gateway"], SHA, REGISTRY)

    def test_invalid_inputs_are_rejected_before_loading(self, docker):
        for services, revision, registry in [
            ([], SHA, REGISTRY),
            (["gateway", "gateway"], SHA, REGISTRY),
            (["../other"], SHA, REGISTRY),
            (["gateway"], "latest", REGISTRY),
            (["gateway"], SHA, ""),
        ]:
            with self.subTest(services=services, revision=revision, registry=registry):
                with self.assertRaises(ValueError):
                    publish(IMAGES, services, revision, registry)
        docker.assert_not_called()
