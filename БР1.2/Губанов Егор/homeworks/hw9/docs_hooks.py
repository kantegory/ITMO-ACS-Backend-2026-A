from pathlib import Path

from mkdocs.structure.files import File


def on_files(files, config):
    student_dir = Path(__file__).resolve().parents[2]
    specification = student_dir / "labs/lab2/services/gateway/openapi.yaml"

    files.append(File.generated(
        config,
        "api/specs/rent.openapi.yaml",
        abs_src_path=str(specification),
    ))

    return files