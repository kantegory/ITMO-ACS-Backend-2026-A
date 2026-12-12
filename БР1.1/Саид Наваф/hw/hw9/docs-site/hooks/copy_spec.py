import os
import shutil


def on_pre_build(config):
    base = os.path.dirname(config["config_file_path"])
    source = os.path.normpath(os.path.join(base, "..", "..", "..", "labs", "lab4", "internal", "docs", "openapi.yaml"))
    target = os.path.join(config["docs_dir"], "api", "openapi.yaml")
    os.makedirs(os.path.dirname(target), exist_ok=True)
    shutil.copyfile(source, target)
