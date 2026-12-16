import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from integration import prepare_images


class PrepareImagesTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.images = Path(directory.name)
        self.compose = ["docker", "compose"]
        self.config = json.dumps({"services": {
            "gateway": {"build": {}, "image": "recipehub-gateway:abc"},
            "blog-service": {"build": {}, "image": "recipehub-blog-service:abc"},
            "postgres": {"image": "postgres:16-alpine"},
        }})

    @patch("integration.subprocess")
    def test_build_only_missing_dependencies(self, docker):
        archive = self.images / "recipehub-gateway.tar"
        archive.touch()
        docker.check_output.side_effect = [self.config, "abc\n"]
        docker.run.return_value.returncode = 1  # Blog is absent on a clean runner.
        prepare_images(self.compose, "abc", ["gateway"], self.images)
        docker.run.assert_any_call(["docker", "image", "load", "--input", archive], check=True)
        docker.run.assert_called_with([*self.compose, "build", "blog-service"], check=True)

    @patch("integration.subprocess")
    def test_missing_artifact_never_triggers_rebuild(self, docker):
        docker.check_output.return_value = self.config
        with self.assertRaises(FileNotFoundError):
            prepare_images(self.compose, "abc", ["gateway"], self.images)
        docker.run.assert_not_called()

    @patch("integration.subprocess")
    def test_wrong_revision_aborts_before_startup(self, docker):
        (self.images / "recipehub-gateway.tar").touch()
        docker.check_output.side_effect = [self.config, "other-commit\n"]
        with self.assertRaisesRegex(ValueError, "Wrong image revision"):
            prepare_images(self.compose, "abc", ["gateway"], self.images)
