import json
import os
import re
import shutil
import sys
from pathlib import Path

SERVICES = ("auth", "catalog", "deals", "messaging", "gateway")


def main():
    if len(sys.argv) != 3:
        raise SystemExit("Укажи путь к application.yaml и папку для манифестов.")

    application, release_dir = map(Path, sys.argv[1:])
    owner = os.getenv("GITHUB_REPOSITORY_OWNER", "").lower()
    revision = os.getenv("GITHUB_SHA", "")
    if not owner:
        raise SystemExit("Не указан владелец репозитория в GITHUB_REPOSITORY_OWNER.")
    if not re.fullmatch(r"[a-f0-9]{40}", revision):
        raise SystemExit("В GITHUB_SHA нужен полный SHA коммита из 40 символов.")
    if not application.is_file():
        raise SystemExit(f"Файл {application} не найден.")

    images = [
        {
            "name": f"docker.io/library/rent-lab7-{service}",
            "newName": f"ghcr.io/{owner}/rent-{service}",
            "newTag": revision,
        }
        for service in SERVICES
    ]
    patch = [{
        "op": "add",
        "path": "/spec/template/spec/containers/0/env/-",
        "value": {"name": "RENT_RELEASE", "value": revision},
    }]
    configuration = {
        "apiVersion": "kustomize.config.k8s.io/v1beta1",
        "kind": "Kustomization",
        "resources": ["application.yaml"],
        "images": images,
        "patches": [
            {
                "target": {"kind": "Deployment", "namespace": "rent"},
                "patch": json.dumps([{
                    "op": "add",
                    "path": "/spec/template/spec/imagePullSecrets",
                    "value": [{"name": "rent-ghcr"}],
                }]),
            },
            {
                "target": {"kind": "Deployment", "name": "gateway", "namespace": "rent"},
                "patch": json.dumps(patch),
            },
        ],
    }

    try:
        release_dir.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(application, release_dir / "application.yaml")
        (release_dir / "kustomization.yaml").write_text(
            json.dumps(configuration, indent=2) + "\n", encoding="utf-8"
        )
        (release_dir / "source-revision.txt").write_text(revision + "\n", encoding="utf-8")
    except OSError as error:
        raise SystemExit(f"Не удалось сохранить манифесты в {release_dir}. {error}") from error


if __name__ == "__main__":
    main()