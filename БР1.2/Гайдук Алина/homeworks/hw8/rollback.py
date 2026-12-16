"""Route explicit rollback requests and recover a failed RecipeHub upgrade."""

import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

from cloud.release import commit, image_references, registry_prefix


HW8 = Path(__file__).resolve().parent
HISTORY_LIMIT = 20
ROLLBACK_DESCRIPTION = re.compile(r"(Automatic|Manual) rollback from ([1-9][0-9]*) to ([1-9][0-9]*)")


def revisions(current, target):
    if type(current) is not int or type(target) is not int or not 0 < target < current:
        raise ValueError("Expected integer Helm revisions with 0 < to < from")
    return current, target


def request(before):
    """Only a separate push changing rollback.json can request a rollback."""
    path = HW8 / "rollback.json"
    if not path.exists():
        return None
    diff = subprocess.check_output([
        "git", "diff", "--name-only", "--no-renames", "-z", commit(before), "HEAD", "--",
    ])
    changed = {os.fsdecode(name) for name in diff.split(b"\0") if name}
    if path.relative_to(Path.cwd()).as_posix() not in changed:
        return None
    if len(changed) != 1 or path.is_symlink():
        raise ValueError("Change only rollback.json in a dedicated push")
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(data, dict) or set(data) != {"from", "to"}:
        raise ValueError("rollback.json requires exactly from and to")
    return revisions(data["from"], data["to"])


def helm(*args):
    return ["helm", *args, "--namespace", os.environ["KUBE_NAMESPACE"]]


def history():
    entries = json.loads(subprocess.check_output(helm(
        "history", os.environ["HELM_RELEASE"], "--max", str(HISTORY_LIMIT), "-o", "json",
    )))
    # Omit raw Helm errors and any release values from the uploaded artifact.
    rows = []
    for entry in entries:
        row = {key: entry[key] for key in ("revision", "updated", "status", "chart")}
        match = ROLLBACK_DESCRIPTION.fullmatch(entry.get("description", ""))
        if match:
            row["rollback"] = match[1]
            row["from"] = int(match[2])
            row["to"] = int(match[3])
        rows.append(row)
    return rows


def values(revision):
    return json.loads(subprocess.check_output(helm(
        "get", "values", os.environ["HELM_RELEASE"], "--revision", str(revision), "-o", "json",
    )))


def check_history(entries, current, target):
    revisions(current, target)
    by_revision = {row["revision"]: row for row in entries}
    if not entries or max(by_revision) != current:
        raise ValueError("The release changed or the request is stale")
    if by_revision[current]["status"] not in {"deployed", "failed"}:
        raise ValueError("A Helm operation is still pending")
    if by_revision.get(target, {}).get("status") not in {"superseded", "deployed"}:
        raise ValueError("Rollback target is missing or was not deployed successfully")
    # Helm can mark a revision superseded even when its HTTP checks failed.
    if any(row.get("rollback") == "Automatic" and row["from"] == target for row in entries):
        raise ValueError("The requested revision previously failed deployment checks")


def rollback(current, target, *, automatic=False, dry_run=False):
    entries = history()
    if automatic and max(row["revision"] for row in entries) == target:
        print("Upgrade created no revision. The previous release is unchanged.")
        return
    check_history(entries, current, target)
    if automatic:
        planned = Path(os.environ["RUNNER_TEMP"]) / "release" / "values.json"
        if values(current) != json.loads(planned.read_text(encoding="utf-8")):
            raise ValueError("The latest revision does not belong to this upgrade")

    expected = values(target)
    image_references(expected, registry_prefix(os.environ["YC_REGISTRY_ID"]))
    kind = "Automatic" if automatic else "Manual"
    description = f"{kind} rollback from {current} to {target}"
    command = helm(
        "rollback", os.environ["HELM_RELEASE"], str(target), "--description", description,
        "--history-max", str(HISTORY_LIMIT), "--wait=legacy", "--timeout", "5m",
    )
    print(description, "(dry run)" if dry_run else "", flush=True)
    if dry_run:
        subprocess.run([*command, "--dry-run=server"], check=True)
        return

    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "expected.json"
        path.write_text(json.dumps(expected), encoding="utf-8")
        subprocess.run(command, check=True)
        subprocess.run(["bash", HW8 / "cloud/verify.sh", path, str(current + 1)],
                       check=True, timeout=300)
    print(f"Restored revision {target} as revision {current + 1}. Health checks passed.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["request", "auto", "manual", "history"])
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    if args.action == "request":
        pair = request(os.environ["BEFORE_SHA"])
        if pair:
            print(f"current={pair[0]}")
            print(f"target={pair[1]}")
    elif args.action == "history":
        print(json.dumps(history(), indent=2))
    elif args.action == "auto":
        base = int(os.environ["BASE_REVISION"])
        rollback(base + 1, base, automatic=True, dry_run=args.dry_run)
    else:
        rollback(int(os.environ["CURRENT_REVISION"]), int(os.environ["TARGET_REVISION"]),
                 dry_run=args.dry_run)


if __name__ == "__main__":
    main()
