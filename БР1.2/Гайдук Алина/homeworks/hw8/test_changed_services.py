from pathlib import Path
import unittest

from changed_services import changed_files, select_services, service_packages


APP = Path(__file__).resolve().parents[2] / "labs" / "lab3"


class ServiceSelectionTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.packages = service_packages(APP)

    def test_first_push_selects_all_six(self):
        files = changed_files(APP, "0" * 40)
        self.assertEqual(select_services(self.packages, files), [
            "blog-service", "catalog-service", "engagement-service",
            "gateway", "identity-service", "recipe-service",
        ])

    def test_shared_import(self):
        self.assertEqual(
            select_services(self.packages, ["internal/domain/events/model.go"]),
            ["blog-service", "engagement-service", "recipe-service"],
        )

    def test_union_of_entry_point_package_and_dockerfile(self):
        files = [
            "cmd/gateway/main.go",
            "internal/transport/http/gateway/proxy.go",
            "internal/usecase/catalog/service.go",
            "docker/blog-service/Dockerfile",
        ]
        self.assertEqual(select_services(self.packages, files),
                         ["blog-service", "catalog-service", "gateway"])

    def test_shared_build_inputs(self):
        for file in ("go.mod", "go.sum", ".dockerignore", "docs/openapi.yaml", "internal/config/config.go"):
            with self.subTest(file=file):
                self.assertEqual(select_services(self.packages, [file]), sorted(self.packages))

    def test_embedded_swagger_files_select_gateway(self):
        for file in ("docs/index.html", "docs/services/recipe.yaml"):
            with self.subTest(file=file):
                self.assertEqual(select_services(self.packages, [file]), ["gateway"])

    def test_no_image_changes(self):
        files = ["internal/usecase/catalog/service_test.go", "docker-compose.yml", "README.md"]
        self.assertEqual(select_services(self.packages, files), [])
        self.assertEqual(select_services(self.packages, changed_files(APP, "HEAD")), [])
