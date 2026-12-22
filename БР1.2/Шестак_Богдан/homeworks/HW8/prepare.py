"""Validate Lab 7 and render a release with immutable application image tags."""

import compileall
import re
import sys
from pathlib import Path

import yaml


SERVICES = (
    "auth-service", "vacancy-service", "resume-service",
    "application-service", "api-gateway",
)


def prepare(source: Path, output: Path, revision: str) -> None:
    if not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise ValueError("Expected a full Git commit SHA")
    if not source.is_dir():
        raise ValueError(f"Missing Lab 7 source directory: {source}")
    for service in SERVICES:
        for name in ("Dockerfile", "requirements.txt"):
            if not (source / service / name).is_file():
                raise ValueError(f"Missing {service}/{name}")
        if not compileall.compile_dir(source / service, quiet=1):
            raise ValueError(f"Python syntax error in {service}")
    if not (source / "api-gateway" / "test_gateway.py").is_file():
        raise ValueError("Missing API Gateway tests")

    documents = []
    seen_services = set()
    workloads = set()
    for path in sorted((source / "k8s").glob("*.yaml")):
        for document in yaml.safe_load_all(path.read_text(encoding="utf-8-sig")):
            if document is None:
                continue
            kind = document["kind"]
            metadata = document["metadata"]
            name = metadata["name"]
            if kind == "Secret":
                raise ValueError("Do not commit Secret manifests; provision secrets on server")
            if kind == "Namespace":
                if name != "job-search":
                    raise ValueError("Unexpected namespace")
            elif metadata.get("namespace") != "job-search":
                raise ValueError(f"{path}: namespace must be job-search")
            if kind == "Deployment" and name in SERVICES:
                containers = document["spec"]["template"]["spec"]["containers"]
                container = next(c for c in containers if c["name"] == name)
                container["image"] = f"job-search/{name}:{revision}"
                container["imagePullPolicy"] = "IfNotPresent"
                seen_services.add(name)
            workloads.add((kind, name))
            documents.append(document)

    required = {("Deployment", name) for name in (*SERVICES, "gateway")}
    required |= {("Service", name) for name in (*SERVICES, "gateway", "postgres", "rabbitmq")}
    required |= {("StatefulSet", "postgres"), ("StatefulSet", "rabbitmq"),
                 ("Namespace", "job-search"), ("Ingress", "gateway")}
    if seen_services != set(SERVICES) or not required <= workloads:
        raise ValueError(f"Incomplete Kubernetes manifests: {sorted(required - workloads)}")
    output.mkdir(parents=True, exist_ok=True)
    (output / "manifests.yaml").write_text(
        yaml.safe_dump_all(documents, sort_keys=False, allow_unicode=True), encoding="utf-8"
    )
    print(f"Validated {len(documents)} Kubernetes resources; revision {revision}")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit("Usage: prepare.py LAB7_DIRECTORY OUTPUT_DIRECTORY COMMIT_SHA")
    prepare(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3])
