import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import rollback
from cloud.release import SERVICES


SHA = "a" * 40
REGISTRY = "crp" + "0" * 17


def history(status="deployed"):
    return [
        {"revision": 2, "status": "superseded", "chart": "recipehub", "updated": "t2"},
        {"revision": 3, "status": status, "chart": "recipehub", "updated": "t3"},
    ]


class RollbackTest(unittest.TestCase):
    def test_only_a_dedicated_change_triggers_rollback(self):
        with tempfile.TemporaryDirectory() as tmp, patch("rollback.subprocess.check_output") as diff:
            root = Path(tmp).resolve()
            hw = root / "ДЗ8"
            hw.mkdir()
            path = hw / "rollback.json"
            with patch.object(rollback, "HW8", hw), patch.object(Path, "cwd", return_value=root):
                self.assertIsNone(rollback.request(SHA))
                path.write_text('{"from": 5, "to": 2}', encoding="utf-8")
                diff.return_value = os.fsencode("ДЗ8/rollback.json") + b"\0"
                self.assertEqual(rollback.request(SHA), (5, 2))
                diff.return_value += b"gateway/main.go\0"
                with self.assertRaisesRegex(ValueError, "dedicated"):
                    rollback.request(SHA)
                diff.return_value = b"gateway/main.go\0"
                self.assertIsNone(rollback.request(SHA))

    def test_invalid_or_stale_requests_are_rejected(self):
        for current, target in [(3, 0), (3, 3), (3, 4), (3, True), (3, "2"), (4, 2), (3, 1)]:
            with self.subTest(current=current, target=target), self.assertRaises(ValueError):
                rollback.check_history(history(), current, target)

    def test_incomplete_or_unhealthy_release_cannot_be_selected(self):
        with self.assertRaisesRegex(ValueError, "pending"):
            rollback.check_history(history("pending-upgrade"), 3, 2)
        entries = history()
        entries[0]["status"] = "failed"
        with self.assertRaisesRegex(ValueError, "not deployed"):
            rollback.check_history(entries, 3, 2)
        entries = history()
        entries[-1].update(rollback="Automatic", **{"from": 2, "to": 1})
        with self.assertRaisesRegex(ValueError, "previously failed"):
            rollback.check_history(entries, 3, 2)

    @patch.dict(os.environ, KUBE_NAMESPACE="recipehub-hw8", HELM_RELEASE="recipehub")
    @patch("rollback.subprocess.check_output")
    def test_history_keeps_rollback_numbers_and_removes_raw_errors(self, read):
        entries = history()
        entries[0]["description"] = "Internal failure details"
        entries[1]["description"] = "Automatic rollback from 2 to 1"
        read.return_value = json.dumps(entries)
        rows = rollback.history()
        self.assertNotIn("description", rows[0])
        self.assertEqual((rows[1]["rollback"], rows[1]["from"], rows[1]["to"]), ("Automatic", 2, 1))

    @patch("rollback.subprocess.run")
    @patch("rollback.history")
    def test_auto_does_not_touch_an_unrelated_revision(self, read, run):
        read.return_value = history()[:1]
        rollback.rollback(3, 2, automatic=True)
        read.return_value = history()
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, RUNNER_TEMP=tmp), \
                patch("rollback.values", return_value={"sourceRevision": SHA}):
            Path(tmp, "release").mkdir()
            Path(tmp, "release/values.json").write_text("{}", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "does not belong"):
                rollback.rollback(3, 2, automatic=True)
        run.assert_not_called()


# Run the actual shell scripts and Python clients against a disposable Helm history.
HELM = r"""
rev=$(cat revision)
case "$1" in
    status) cat "status-$rev.json" ;;
    history) cat history.json ;;
    get) [[ "$2 $4" == "values --revision" ]] && cat "values-$5.json" ;;
    lint) exit 0 ;;
    upgrade)
        if [[ "$*" == *"--dry-run=server"* ]]; then
            [[ "$FAIL" != dry-run ]]
        else
            echo 3 > revision
            [[ "$FAIL" != upgrade ]]
        fi ;;
    rollback)
        [[ "$3" == 2 && "$rev" == 3 && "$*" == *"--wait=legacy"* ]]
        echo "$3" >> rolled-back
        echo 4 > revision ;;
    *) exit 99 ;;
esac
"""
KUBECTL = r"""
case "$*" in
    *"can-i patch deployments.apps"*kube-system*|*"can-i get secrets"*|*"can-i create rolebindings"*|*"can-i list nodes"*)
        echo no; exit 1 ;;
    *"get pods -o json"*) cat "pods-$(cat revision).json" ;;
    *) exit 0 ;;
esac
"""
CURL = r"""
rev=$(cat revision)
echo "$rev $*" >> requests
if [[ "$*" == */healthz ]]; then
    echo '{"service":"gateway","status":"ok"}'
elif [[ "$FAIL" == recovery || "$FAIL" == api && "$rev" == 3 ]]; then
    echo '{"data":[]}'
else
    echo '{"data":[1]}'
fi
"""


@unittest.skipUnless(sys.platform == "linux", "The deployment runner uses Linux")
class DeploymentTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        for name, script in [("helm", HELM), ("kubectl", KUBECTL), ("curl", CURL)]:
            tool = self.root / name
            tool.write_text("#!/bin/bash\nset -eu\n" + script, encoding="utf-8")
            tool.chmod(0o700)
        self.env = dict(os.environ, PATH=f"{self.root}:{os.environ['PATH']}", RUNNER_TEMP=temp.name,
                        PYTHONDONTWRITEBYTECODE="1",
                        BASE_REVISION="2", GITHUB_SHA="b" * 40, CHART_DIR="chart", SERVICES="[]",
                        CHART_CHANGED="true", YC_REGISTRY_ID=REGISTRY, HELM_RELEASE="recipehub",
                        KUBECONFIG="unused", KUBE_NAMESPACE="recipehub-hw8", APP_BASE_URL="http://test.invalid")
        for rev in (2, 3, 4):
            images = {s: {"image": f"cr.yandex/{REGISTRY}/recipehub-{s}@sha256:" + "1" * 64}
                      for s in SERVICES}
            values = {"sourceRevision": "b" * 40 if rev == 3 else SHA, "services": images}
            status = {"info": {"status": "deployed"}, "version": rev, "config": values}
            pods = [{"metadata": {"labels": {"app": name}},
                     "spec": {"containers": [{"name": "app", "image": spec["image"]}]},
                     "status": {"containerStatuses": [{"name": "app", "ready": True,
                                                       "imageID": spec["image"]}]}}
                    for name, spec in images.items()]
            for key, data in [("status", status), ("values", values), ("pods", {"items": pods})]:
                (self.root / f"{key}-{rev}.json").write_text(json.dumps(data), encoding="utf-8")

    def execute(self, failure, manual=False):
        status = "failed" if failure == "upgrade" else "deployed"
        (self.root / "history.json").write_text(json.dumps(history(status)), encoding="utf-8")
        (self.root / "revision").write_text("3" if manual else "2", encoding="utf-8")
        self.env.update(FAIL=failure, CURRENT_REVISION="3", TARGET_REVISION="2")
        cmd = ([sys.executable, rollback.HW8 / "rollback.py", "manual"] if manual
               else ["bash", rollback.HW8 / "cloud/deploy.sh"])
        return subprocess.run(cmd, cwd=self.root, env=self.env, stdout=subprocess.PIPE,
                              stderr=subprocess.STDOUT, text=True, timeout=30)

    def test_helm_and_api_failures_restore_once_but_keep_the_job_red(self):
        for failure in ("upgrade", "api"):
            with self.subTest(failure=failure):
                run = self.execute(failure)
                self.assertNotEqual(run.returncode, 0)
                self.assertIn("Restored revision 2 as revision 4", run.stdout)
                self.assertEqual((self.root / "rolled-back").read_text(), "2\n")
                (self.root / "rolled-back").unlink()

    def test_failed_recovery_is_reported_without_recursion(self):
        run = self.execute("recovery")
        self.assertNotEqual(run.returncode, 0)
        self.assertIn("Automatic recovery failed", run.stdout)
        self.assertEqual((self.root / "rolled-back").read_text(), "2\n")

    def test_dry_run_and_verification_only_failure_never_roll_back(self):
        for failure in ("dry-run", "recovery"):
            with self.subTest(failure=failure):
                self.env["CHART_CHANGED"] = "true" if failure == "dry-run" else "false"
                run = self.execute(failure)
                self.assertNotEqual(run.returncode, 0)
                self.assertFalse((self.root / "rolled-back").exists())
                self.assertEqual((self.root / "revision").read_text(), "2")

    def test_manual_rollback_rechecks_both_endpoints(self):
        run = self.execute("", manual=True)
        self.assertEqual(run.returncode, 0, run.stdout)
        requests = (self.root / "requests").read_text().splitlines()
        self.assertEqual([line.split()[-1] for line in requests],
                         ["http://test.invalid/healthz", "http://test.invalid/api/v1/dish-types"])

    def test_successful_upgrade_never_rolls_back(self):
        run = self.execute("")
        self.assertEqual(run.returncode, 0, run.stdout)
        self.assertFalse((self.root / "rolled-back").exists())
        self.assertIn("Verified Helm revision 3", run.stdout)
