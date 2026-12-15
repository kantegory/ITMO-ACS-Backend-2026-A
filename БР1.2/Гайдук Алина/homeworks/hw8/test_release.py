import json
from pathlib import Path
import shutil
import subprocess
import unittest

from cloud.release import SERVICES, baseline, plan, registry_prefix, running_images, verify


PREFIX = registry_prefix("crp" + "0" * 17)
OLD, NEW = "a" * 40, "b" * 40
CHART = Path(__file__).resolve().parents[2] / "labs" / "lab7" / "chart"


def image(service, digit="1"):
    return f"{PREFIX}{service}@sha256:{digit * 64}"


def pod(service):
    return {
        "metadata": {"labels": {"app": service}},
        "spec": {"containers": [{"name": "app", "image": f"{PREFIX}{service}:{OLD}"}]},
        "status": {"containerStatuses": [{"name": "app", "ready": True, "imageID": image(service)}]},
    }


def release():
    return {
        "info": {"status": "deployed"},
        "version": 2,
        "config": {
            "sourceRevision": OLD,
            "services": {name: {"image": image(name)} for name in SERVICES},
        },
    }


def render(values):
    return subprocess.check_output(
        ["helm", "template", "recipehub", str(CHART), "--values", "-"],
        input=json.dumps(values), text=True, encoding="utf-8",
    )


class ReleaseTest(unittest.TestCase):
    def test_migrate_initial_tag_to_ready_pod_digests(self):
        status = release()
        status["config"] = {"imagePrefix": PREFIX, "imageTag": OLD}
        self.assertEqual(baseline(status), (2, OLD))
        upgrade, values = plan(status, 2, PREFIX, [], {"services": {}}, NEW, False,
                               [pod(name) for name in SERVICES])
        self.assertTrue(upgrade)
        self.assertEqual(values["services"], release()["config"]["services"])
        self.assertEqual(values["sourceRevision"], NEW)
        self.assertNotIn("imageTag", values)

    def test_unready_missing_or_inconsistent_pods_block_migration(self):
        pods = [pod(name) for name in sorted(SERVICES)]
        tags = {name: f"{PREFIX}{name}:{OLD}" for name in SERVICES}
        with self.assertRaisesRegex(ValueError, "Missing pods"):
            running_images(pods[1:], tags)
        other = pod("gateway")
        other["status"]["containerStatuses"][0]["imageID"] = image("gateway", "2")
        with self.assertRaisesRegex(ValueError, "Replicas"):
            running_images(pods + [other], tags)
        other["status"]["containerStatuses"][0]["ready"] = False
        with self.assertRaisesRegex(ValueError, "not ready"):
            running_images(pods + [other], tags)

    def test_only_selected_image_changes_and_other_settings_survive(self):
        current = release()
        current["config"]["services"]["gateway"]["replicas"] = 2
        delta = {"services": {"gateway": {"image": image("gateway", "2")}}}
        upgrade, values = plan(current, 2, PREFIX, ["gateway"], delta, NEW, False, [])
        self.assertTrue(upgrade)
        expected = release()["config"]["services"]
        expected["gateway"] = {"image": image("gateway", "2"), "replicas": 2}
        self.assertEqual(values["services"], expected)
        self.assertEqual(values["sourceRevision"], NEW)

    def test_chart_only_upgrade_and_noop(self):
        for changed in [True, False]:
            upgrade, values = plan(release(), 2, PREFIX, [], {"services": {}}, NEW, changed, [])
            self.assertEqual(upgrade, changed)
            self.assertEqual(values["sourceRevision"], NEW if changed else OLD)
            self.assertEqual(values["services"], release()["config"]["services"])

    def test_missing_extra_or_untrusted_images_are_rejected(self):
        for images in [
            {}, {"gateway": {"image": image("gateway")}, "blog-service": {}},
            {"gateway": {"image": f"{PREFIX}gateway:latest"}},
            {"gateway": {"image": image("recipe-service")}},
            {"gateway": {"image": image("gateway").replace("cr.yandex", "example.org")}},
        ]:
            with self.subTest(images=images), self.assertRaises(ValueError):
                plan(release(), 2, PREFIX, ["gateway"], {"services": images}, NEW, False, [])

    def test_failed_or_replaced_baseline_is_rejected(self):
        status = release()
        with self.assertRaisesRegex(ValueError, "revision changed"):
            plan(status, 1, PREFIX, [], {"services": {}}, NEW, True, [])
        status["info"]["status"] = "failed"
        with self.assertRaisesRegex(ValueError, "deployed"):
            baseline(status)

    def test_check_values_and_actual_image_ids_after_rollout(self):
        pods = [pod(name) for name in sorted(SERVICES)]
        for item in pods:
            item["spec"]["containers"][0]["image"] = item["status"]["containerStatuses"][0]["imageID"]
        values = release()["config"]
        self.assertEqual(verify(release(), values, pods, PREFIX)["gateway"], image("gateway"))
        with self.assertRaisesRegex(ValueError, "Helm values"):
            verify(release(), {**values, "sourceRevision": NEW}, pods, PREFIX)
        pods[0]["status"]["containerStatuses"][0]["imageID"] = image("blog-service", "2")
        with self.assertRaisesRegex(ValueError, "digests differ"):
            verify(release(), values, pods, PREFIX)

    def test_check_tagged_installation_after_rollback(self):
        pods = [pod(name) for name in sorted(SERVICES)]
        values = {"imagePrefix": PREFIX, "imageTag": OLD}
        self.assertEqual(verify({"config": values}, values, pods, PREFIX)["gateway"], image("gateway"))
        pods[0]["status"]["containerStatuses"][0]["imageID"] = image("gateway")
        with self.assertRaisesRegex(ValueError, "pinned image"):
            verify({"config": values}, values, pods, PREFIX)

    @unittest.skipUnless(shutil.which("helm"), "Helm is required to compare manifests")
    def test_only_blog_app_and_init_container_change_in_rendered_chart(self):
        name = "blog-service"
        delta = {"services": {name: {"image": image(name, "2")}}}
        _, values = plan(release(), 2, PREFIX, [name], delta, NEW, False, [])
        previous = render(release()["config"])
        self.assertEqual(previous.count(image(name)), 2)
        self.assertEqual(render(values), previous.replace(image(name), image(name, "2")))
        self.assertIn("recipehub-gateway:local", render({}))
