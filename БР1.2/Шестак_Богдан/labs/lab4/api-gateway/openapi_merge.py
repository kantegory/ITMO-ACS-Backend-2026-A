"""Сборка публичной документации из актуальных схем микросервисов."""

from copy import deepcopy


def merge_schemas(base, services):
    result = deepcopy(base)
    result["info"]["title"] = "Сайт для поиска работы"
    result["info"]["description"] = "Регистрация, вакансии, резюме и отклики через единый API Gateway."
    result["servers"] = [{"url": "/"}]
    result.setdefault("components", {})
    result.setdefault("tags", [])
    methods = {"get", "post", "put", "patch", "delete", "options", "head"}

    for service, document in services.items():
        document = deepcopy(document)
        components = document.get("components", {})
        security_names = {
            name: "BearerAuth" if scheme.get("type") == "http" and scheme.get("scheme", "").lower() == "bearer"
            else f"{service}_{name}"
            for name, scheme in components.get("securitySchemes", {}).items()
        }

        def component_name(kind, name):
            return security_names[name] if kind == "securitySchemes" else f"{service}_{name}"

        # Одноимённые модели разных сервисов не должны заменять друг друга.
        refs = {
            f"#/components/{kind}/{name}": f"#/components/{kind}/{component_name(kind, name)}"
            for kind, entries in components.items()
            for name in entries
        }

        def rewrite(value):
            if isinstance(value, list):
                return [rewrite(item) for item in value]
            if not isinstance(value, dict):
                return value
            rewritten = {}
            for key, item in value.items():
                if key == "$ref" and isinstance(item, str):
                    rewritten[key] = refs.get(item, item)
                elif key == "mapping" and isinstance(item, dict):
                    rewritten[key] = {name: refs.get(ref, ref) for name, ref in item.items()}
                elif key == "security":
                    rewritten[key] = [
                        {security_names[name]: scopes for name, scopes in requirement.items()}
                        for requirement in item
                    ]
                else:
                    rewritten[key] = rewrite(item)
            return rewritten

        document = rewrite(document)
        for kind, entries in document.get("components", {}).items():
            target = result["components"].setdefault(kind, {})
            for name, value in entries.items():
                merged_name = component_name(kind, name)
                if kind == "securitySchemes" and merged_name == "BearerAuth":
                    value = {
                        "type": "http", "scheme": "bearer", "bearerFormat": "JWT",
                        "description": "Введите access_token из ответа регистрации или входа без префикса Bearer. Один токен используется всеми сервисами.",
                    }
                target[merged_name] = value

        for path, item in document.get("paths", {}).items():
            if path == "/health" or "internal" in path.strip("/").split("/"):
                continue
            item.pop("servers", None)
            for method, operation in item.items():
                if method in methods:
                    operation["operationId"] = f"{service}_{operation.get('operationId', method + '_' + path)}"
                    operation.pop("servers", None)
                    if "security" not in operation and "security" in document:
                        operation["security"] = document["security"]
            target = result["paths"].setdefault(path, {})
            for key, value in item.items():
                if key in methods and key in target:
                    raise ValueError(f"Duplicate public operation: {key} {path}")
                target[key] = value
        for tag in document.get("tags", []):
            if tag not in result["tags"]:
                result["tags"].append(tag)
    return result
