"""Run the LR4 collection against an isolated RecipeHub Compose project."""

import argparse
import json
import os
from pathlib import Path
import subprocess
import uuid
import xml.etree.ElementTree as ET


HERE = Path(__file__).resolve().parent
LABS = HERE.parents[1] / "labs"
APP = Path(os.environ.get("APP_DIR", LABS / "lab3")).resolve()
COLLECTION = Path(os.environ.get(
    "POSTMAN_COLLECTION", LABS / "lab4/postman/RecipeHub-LR4.postman_collection.json"
)).resolve()


def prepare_images(compose, revision, services, images):
    config = json.loads(subprocess.check_output([*compose, "config", "--format", "json"]))
    app_images = {
        name: spec["image"] for name, spec in config["services"].items() if "build" in spec
    }
    if not isinstance(services, list) or not set(services) <= app_images.keys():
        raise ValueError("Selected services do not match the Compose configuration")

    for service in services:
        archive = images / f"recipehub-{service}.tar"
        if not archive.is_file():
            raise FileNotFoundError(f"Missing build artifact: {archive}")
        subprocess.run(["docker", "image", "load", "--input", archive], check=True)
        actual = subprocess.check_output([
            "docker", "image", "inspect", "--format",
            '{{index .Config.Labels "org.opencontainers.image.revision"}}', app_images[service],
        ], text=True).strip()
        if actual != revision:
            raise ValueError(f"Wrong image revision for {service}: {actual}")

    # This job has no registry access. Build missing test dependencies locally.
    missing = []
    for service, image in app_images.items():
        if service in services:
            continue
        present = subprocess.run(
            ["docker", "image", "inspect", image], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
        )
        if present.returncode:
            missing.append(service)
    if missing:
        print("Building test dependencies:", ", ".join(missing), flush=True)
        subprocess.run([*compose, "build", *missing], check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--services", type=json.loads, default=[], help="JSON array from the CI job")
    parser.add_argument("--images", type=Path, help="Directory with the build job's TAR files")
    parser.add_argument("--report", type=Path, default=HERE / "evidence/newman.xml")
    args = parser.parse_args()
    if args.services and not args.images:
        parser.error("--images is required for selected services")

    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=APP, text=True).strip()
    os.environ.update(RECIPEHUB_IMAGE_TAG=revision, RECIPEHUB_IMAGE_VERSION=revision)
    compose = [
        "docker", "compose", "--project-name", f"recipehub-hw8-{uuid.uuid4().hex[:12]}",
        "--env-file", os.devnull, "-f", APP / "docker-compose.yml", "-f", HERE / "compose.ci.yaml",
    ]
    prepare_images(compose, revision, args.services, args.images)
    report = args.report.resolve()
    report.parent.mkdir(parents=True, exist_ok=True)
    try:
        subprocess.run([*compose, "up", "--no-build", "--wait", "--wait-timeout", "180"], check=True)
        address = subprocess.check_output([*compose, "port", "gateway", "8080"], text=True).strip()
        subprocess.run([
            "npx.cmd" if os.name == "nt" else "npx", "--yes", "newman@6.2.3", "run", COLLECTION,
            "--env-var", f"baseUrl=http://{address}", "--env-var", "checkNginx=false",
            "--timeout-request", "10000", "--timeout", "120000",
            "--reporters", "cli,junit", "--reporter-junit-export", report,
        ], check=True)
        if ET.parse(report).find(".//testcase") is None:
            raise RuntimeError("Newman did not run any assertions")
    except subprocess.CalledProcessError:
        subprocess.run([*compose, "ps", "--all"])
        raise
    finally:
        subprocess.run([*compose, "down", "--volumes"], check=True)


if __name__ == "__main__":
    main()
