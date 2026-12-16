"""Publish the same contracts served by Gateway and the checked Postman exports."""

import json
from pathlib import Path

from mkdocs.exceptions import PluginError
from mkdocs.structure.files import File


ROOT = Path(__file__).resolve().parents[1]
CONTRACTS = ROOT.parents[1] / "labs" / "lab3" / "docs"
SERVICES = ("identity", "catalog", "recipe", "blog", "engagement")


def on_files(files, config, **kwargs):
    # Preserve the relative $ref paths between services/*.yaml and openapi.yaml.
    sources = {"api/specs/openapi.yaml": CONTRACTS / "openapi.yaml"}
    for service in SERVICES:
        name = f"services/{service}.yaml"
        sources[f"api/specs/{name}"] = CONTRACTS / name

    sources["postman/RecipeHub.postman_collection.json"] = ROOT / "postman/RecipeHub.postman_collection.json"
    for environment in ("local", "cloud"):
        name = f"postman/{environment}.postman_environment.json"
        path = ROOT / name
        values = json.loads(path.read_text(encoding="utf-8"))["values"]
        if any(v.get("value") and v["key"] != "baseUrl" for v in values):
            raise PluginError(f"Очистите данные запуска в {name} перед публикацией.")
        sources[name] = path

    for uri, path in sources.items():
        files.append(File.generated(config, uri, abs_src_path=str(path)))
    return files
