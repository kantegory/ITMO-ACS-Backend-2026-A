"""Локальная проверка Helm без доступа к кластеру. Нужны helm и PyYAML."""

from pathlib import Path
import subprocess
import unittest

import yaml


LAB = Path(__file__).resolve().parent
CHART = LAB.parent / "lab7" / "chart"
VALUES = LAB / "resources.yaml"
HPA = LAB / "hpa.yaml"


def render(*overrides):
    manifest = subprocess.check_output(
        ["helm", "template", "recipehub", str(CHART), *overrides], encoding="utf-8"
    )
    return {(o["kind"], o["metadata"]["name"]): o for o in yaml.safe_load_all(manifest) if o}


class ResourcesTest(unittest.TestCase):
    def test_autoscaling_only_changes_identity_replica_management(self):
        fixed = render("-f", str(VALUES))
        scaled = render("-f", str(VALUES), "-f", str(HPA))
        name = "identity-service"
        hpa = scaled.pop(("HorizontalPodAutoscaler", name))
        self.assertEqual(hpa["apiVersion"], "autoscaling/v2")
        spec = hpa["spec"]
        self.assertEqual(spec["scaleTargetRef"], {
            "apiVersion": "apps/v1", "kind": "Deployment", "name": name,
        })
        self.assertEqual((spec["minReplicas"], spec["maxReplicas"]), (1, 3))
        self.assertEqual(spec["metrics"], [{"type": "Resource", "resource": {
            "name": "cpu", "target": {"type": "Utilization", "averageUtilization": 60},
        }}])
        for direction, window in (("scaleUp", 0), ("scaleDown", 90)):
            self.assertEqual(spec["behavior"][direction], {
                "stabilizationWindowSeconds": window,
                "policies": [{"type": "Pods", "value": 1, "periodSeconds": 30}],
            })
        self.assertEqual(fixed["Deployment", name]["spec"].pop("replicas"), 1)
        self.assertEqual(scaled, fixed)

    def test_only_app_resources_change(self):
        baseline = render()
        tuned = render("--values", str(VALUES))
        overrides = yaml.safe_load(VALUES.read_text(encoding="utf-8"))["services"]
        defaults = yaml.safe_load((CHART / "values.yaml").read_text(encoding="utf-8"))
        self.assertEqual(set(overrides), set(defaults["services"]))
        for name, service in overrides.items():
            spec = baseline["Deployment", name]["spec"]
            self.assertEqual(spec["replicas"], 1)
            container, = spec["template"]["spec"]["containers"]
            self.assertEqual(container["name"], "app")
            self.assertEqual(container["resources"], defaults["appResources"])
            container["resources"] = service["resources"]
        self.assertEqual(tuned, baseline)

    def test_image_override_preserves_resources(self):
        image = "example.invalid/identity@sha256:" + "1" * 64
        tuned = render("--values", str(VALUES), "--set-string", "services.identity-service.image=" + image)
        pod = tuned["Deployment", "identity-service"]["spec"]["template"]["spec"]
        app, = pod["containers"]
        self.assertEqual(app["image"], image)
        self.assertEqual(pod["initContainers"][0]["image"], image)
        self.assertEqual(app["resources"]["limits"]["cpu"], "1")
        self.assertEqual(app["resources"]["requests"]["cpu"], "250m")


if __name__ == "__main__":
    unittest.main()
