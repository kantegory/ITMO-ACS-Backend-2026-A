"""Build the Helm override file from a deployed release and this run's image delta."""

import json
import os
from pathlib import Path
import re
import subprocess
import sys


SERVICES = {"gateway", "identity-service", "catalog-service", "recipe-service",
            "blog-service", "engagement-service"}


def commit(value):
    if not isinstance(value, str) or not re.fullmatch(r"[a-f0-9]{40}", value):
        raise ValueError("Expected a full Git commit SHA")
    return value


def baseline(status):
    if status["info"]["status"] != "deployed":
        raise ValueError("Expected a deployed Helm release")
    values = status["config"]
    # baseline.sh initially installs all six services with one Git tag.
    sha = commit(values.get("sourceRevision", values.get("imageTag")))
    return int(status["version"]), sha


def registry_prefix(registry):
    if not re.fullmatch(r"[a-z0-9]{20}", registry):
        raise ValueError("Invalid YC_REGISTRY_ID")
    return f"cr.yandex/{registry}/recipehub-"


def check_image(prefix, service, image):
    pattern = re.escape(prefix + service) + r"@sha256:[a-f0-9]{64}"
    if not isinstance(image, str) or not re.fullmatch(pattern, image):
        raise ValueError(f"Expected a pinned image from the project registry for {service}")


def running_images(pods, expected):
    """Match both the requested reference and the image ID reported by K3s."""
    images = {}
    for pod in pods:
        meta = pod["metadata"]
        name = meta.get("labels", {}).get("app")
        if name not in SERVICES or meta.get("deletionTimestamp"):
            continue
        spec = next((c for c in pod["spec"]["containers"] if c["name"] == "app"), None)
        statuses = pod.get("status", {}).get("containerStatuses", [])
        app = next((c for c in statuses if c["name"] == "app"), None)
        if not spec or spec["image"] != expected[name] or not app or not app["ready"]:
            raise ValueError(f"{name} is not ready with its expected image")
        if images.setdefault(name, app["imageID"]) != app["imageID"]:
            raise ValueError(f"Replicas of {name} use different images")
    if images.keys() != SERVICES:
        raise ValueError(f"Missing pods for {sorted(SERVICES - images.keys())}")
    return images


def plan(status, revision, prefix, selected, delta, sha, chart_changed, pods):
    current, base = baseline(status)
    if current != revision:
        raise ValueError("Helm revision changed during CI. Run the workflow again.")
    if (not isinstance(selected, list) or len(set(selected)) != len(selected)
            or not set(selected) <= SERVICES):
        raise ValueError("Invalid service selection")
    if set(delta) != {"services"} or delta["services"].keys() != set(selected):
        raise ValueError("Published services differ from the build matrix")

    values = status["config"].copy()
    migrate = "sourceRevision" not in values
    images = image_references(values, prefix)
    if migrate:
        images = running_images(pods, images)
        values.pop("imagePrefix")
        values.pop("imageTag")

    for name in selected:
        images[name] = delta["services"][name]["image"]
    for name, image in images.items():
        check_image(prefix, name, image)

    upgrade = migrate or bool(selected) or chart_changed
    values["sourceRevision"] = commit(sha) if upgrade else base
    overrides = values.get("services", {})
    values["services"] = {
        name: {**overrides.get(name, {}), "image": image} for name, image in images.items()
    }
    return upgrade, values


def image_references(values, prefix):
    """Validate rollback targets, including the original SHA-tagged installation."""
    if "sourceRevision" not in values:
        if values["imagePrefix"] != prefix:
            raise ValueError("Initial release belongs to a different registry")
        tag = commit(values["imageTag"])
        return {name: f"{prefix}{name}:{tag}" for name in SERVICES}
    commit(values["sourceRevision"])
    images = {name: values["services"][name]["image"] for name in SERVICES}
    for name, image in images.items():
        check_image(prefix, name, image)
    return images


def verify(status, values, pods, prefix):
    if values != status["config"]:
        raise ValueError("Deployed Helm values differ from the release plan")
    expected = image_references(values, prefix)
    actual = running_images(pods, expected)
    if "sourceRevision" in values and actual != expected:
        raise ValueError("Running image digests differ from the release plan")
    for name, image in actual.items():
        check_image(prefix, name, image)
    return actual


def get_pods():
    result = subprocess.check_output([
        "kubectl", "--namespace", os.environ["KUBE_NAMESPACE"], "--request-timeout=30s",
        "get", "pods", "-o", "json",
    ])
    return json.loads(result)["items"]


def main():
    status = json.load(sys.stdin)
    revision, sha = baseline(status)
    command = sys.argv[1]
    if command == "baseline":
        print(f"revision={revision}")
        print(f"sha={sha}")
        return

    path = Path(sys.argv[2])
    if command == "prepare":
        selected = json.loads(os.environ["SERVICES"])
        artifact = path.parent / "images.json"
        delta = json.loads(artifact.read_text(encoding="utf-8")) if selected else {"services": {}}
        upgrade, values = plan(
            status, int(os.environ["BASE_REVISION"]), registry_prefix(os.environ["YC_REGISTRY_ID"]),
            selected, delta, os.environ["GITHUB_SHA"], os.environ["CHART_CHANGED"] == "true",
            get_pods() if "sourceRevision" not in status["config"] else [],
        )
        path.write_text(json.dumps(values, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print("upgrade" if upgrade else "verify")
    elif command == "verify":
        if len(sys.argv) > 3 and revision != int(sys.argv[3]):
            raise ValueError("Unexpected Helm revision after deployment or rollback")
        values = json.loads(path.read_text(encoding="utf-8"))
        actual = verify(status, values, get_pods(), registry_prefix(os.environ["YC_REGISTRY_ID"]))
        for name in sorted(SERVICES):
            print(name, actual[name])
        print(f"Verified Helm revision {revision} at {sha}")
    else:
        raise ValueError("Unknown release command")


if __name__ == "__main__":
    main()
