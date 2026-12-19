"""Add the API's canonical specification to the generated documentation site."""

from pathlib import Path

from mkdocs.structure.files import File


def on_files(files, config, **kwargs):
    spec = Path(__file__).resolve().parents[3] / "labs" / "lab1" / "openapi.yaml"
    files.append(File.generated(config, "assets/openapi.yaml", content=spec.read_bytes()))
    return files
