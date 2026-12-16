"""Publish the tested RecipeHub images and export immutable references for Helm."""

import argparse
import json
import os
from pathlib import Path
import re
import subprocess


def docker(*args):
    return subprocess.check_output(["docker", "image", *args], text=True).strip()


def check_revision(image, revision):
    version = docker("inspect", "--format",
                     '{{index .Config.Labels "org.opencontainers.image.revision"}}', image)
    if version != revision:
        raise ValueError(f"Unexpected revision of {image}: {version}")


def publish(images, services, revision, registry_id):
    if not re.fullmatch(r"[a-z0-9]{20}", registry_id):
        raise ValueError("Invalid YC_REGISTRY_ID")
    if not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise ValueError("Invalid commit SHA")
    if not isinstance(services, list) or not services or len(set(services)) != len(services):
        raise ValueError("Expected a non-empty list of unique services")

    # Check every archive before changing the registry.
    for service in services:
        if not re.fullmatch(r"[a-z][a-z0-9-]*", service):
            raise ValueError(f"Invalid service name: {service}")
        docker("load", "--input", images / f"recipehub-{service}.tar")
        check_revision(f"recipehub-{service}:{revision}", revision)

    pinned = {}
    for service in services:
        repository = f"cr.yandex/{registry_id}/recipehub-{service}"
        tag = f"{repository}:{revision}"
        docker("tag", f"recipehub-{service}:{revision}", tag)
        print(f"Pushing {tag}", flush=True)
        output = docker("push", "--platform", "linux/amd64", tag)
        match = re.search(r"\bdigest:\s+(sha256:[0-9a-f]{64})\b", output)
        if not match:
            raise RuntimeError(f"No registry digest returned for {tag}")
        reference = f"{repository}@{match[1]}"
        docker("pull", "--quiet", "--platform", "linux/amd64", reference)
        check_revision(reference, revision)
        print(f"Verified {reference}", flush=True)
        pinned[service] = {"image": reference}
    return {"services": pinned}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--services", type=json.loads, required=True)
    parser.add_argument("--images", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    values = publish(args.images, args.services, os.environ["GITHUB_SHA"], os.environ["YC_REGISTRY_ID"])
    args.output.write_text(json.dumps(values, indent=2, sort_keys=True) + "\n", encoding="utf-8")
