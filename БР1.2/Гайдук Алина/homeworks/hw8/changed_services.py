"""Print the RecipeHub services affected by a push as a JSON array."""

import json
import os
from pathlib import Path, PurePosixPath
import subprocess
import sys


def service_packages(app):
    """Include the entry point and transitive local imports of each Docker build."""
    output = subprocess.check_output(
        ["go", "list", "-mod=readonly", "-f",
         '{{.Module.Path}} {{.ImportPath}} {{join .Deps " "}}', "./cmd/..."],
        cwd=app, text=True,
        env={**os.environ, "GOOS": "linux", "GOARCH": "amd64", "CGO_ENABLED": "0"},
    )
    packages = {}
    for line in output.splitlines():
        module, entry, *imports = line.split()
        prefix = module + "/"
        packages[entry.split("/")[-1]] = {
            name.removeprefix(prefix) for name in [entry, *imports] if name.startswith(prefix)
        }
    if not packages:
        raise ValueError("No Go services found in cmd/")
    return packages


def changed_files(app, base):
    """None means no reliable baseline. An empty list means no application changes."""
    if not base or base == "0" * 40:
        return None
    revision = subprocess.run(
        ["git", "rev-parse", "--verify", "--quiet", "--end-of-options", base + "^{commit}"],
        cwd=app, capture_output=True, text=True,
    )
    if revision.returncode:
        print("Base commit unavailable, selecting all services.", file=sys.stderr)
        return None
    # Treat a move as a deletion and an addition, even across service boundaries.
    diff = subprocess.check_output(
        ["git", "diff", "--relative", "--name-only", "--no-renames", "-z",
         revision.stdout.strip(), "HEAD", "--", "."],
        cwd=app,
    )
    return [os.fsdecode(name) for name in diff.split(b"\0") if name]


def select_services(packages, files):
    if files is None:
        return sorted(packages)

    selected = set()
    for name in files:
        if name in {"go.mod", "go.sum", ".dockerignore", "docs/openapi.yaml"}:
            return sorted(packages)
        path = PurePosixPath(name)
        if name == "docs/index.html" or path.match("docs/services/*.yaml"):
            selected.add("gateway")
        elif path.suffix == ".go" and not name.endswith("_test.go"):
            selected.update(service for service, deps in packages.items() if str(path.parent) in deps)
        elif path.match("docker/*/Dockerfile") and path.parent.name in packages:
            selected.add(path.parent.name)
    return sorted(selected)


if __name__ == "__main__":
    app_dir = Path(sys.argv[1])
    changes = changed_files(app_dir, sys.argv[2])
    print(json.dumps(select_services(service_packages(app_dir), changes)))
