import unittest
from unittest.mock import patch

import httpx

from main import app


class GatewayTests(unittest.IsolatedAsyncioTestCase):
    async def test_docs_and_proxy(self):
        real_client = httpx.AsyncClient
        seen = []

        def upstream(request):
            if request.url.path == "/openapi.json":
                name = request.url.host.split("-")[0]
                return httpx.Response(200, json={
                    "openapi": "3.1.0",
                    "paths": {
                        f"/{name}/example": {"get": {
                            "operationId": "example",
                            "security": [{"HTTPBearer": []}],
                            "responses": {"200": {"description": "OK", "content": {
                                "application/json": {"schema": {"$ref": "#/components/schemas/User"}}
                            }}},
                        }},
                        "/health": {"get": {}},
                        "/resumes/internal/{id}": {"get": {}},
                    },
                    "components": {
                        "schemas": {"User": {"type": "object", "description": name}},
                        "securitySchemes": {"HTTPBearer": {"type": "http", "scheme": "bearer"}},
                    },
                })
            seen.append(request)
            return httpx.Response(200, json={"ok": True})

        transport = httpx.MockTransport(upstream)
        with patch("main.httpx.AsyncClient", side_effect=lambda **kw: real_client(transport=transport, **kw)):
            async with real_client(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
                schema = (await client.get("/openapi.json")).json()
                self.assertNotIn("/{path}", schema["paths"])
                self.assertNotIn("/resumes/internal/{id}", schema["paths"])
                ids = []
                for name in ("auth", "vacancy", "resume", "application"):
                    operation = schema["paths"][f"/{name}/example"]["get"]
                    ids.append(operation["operationId"])
                    self.assertEqual(operation["security"], [{"BearerAuth": []}])
                    ref = operation["responses"]["200"]["content"]["application/json"]["schema"]["$ref"]
                    self.assertEqual(ref, f"#/components/schemas/{name}_User")
                    self.assertIn(f"{name}_User", schema["components"]["schemas"])
                self.assertEqual(len(set(ids)), 4)
                self.assertEqual(set(schema["components"]["securitySchemes"]), {"BearerAuth"})
                self.assertEqual(schema["components"]["securitySchemes"]["BearerAuth"]["scheme"], "bearer")
                self.assertEqual((await client.get("/docs")).status_code, 200)
                self.assertEqual((await client.get("/health")).status_code, 200)
                response = await client.post("/vacancies/3/apply?tag=a&tag=b", json={"resume_id": 2}, headers={"Authorization": "Bearer test"})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(seen[-1].url.host, "application-service")
                self.assertEqual(seen[-1].url.params.get_list("tag"), ["a", "b"])
                self.assertEqual(seen[-1].headers["authorization"], "Bearer test")
                self.assertEqual(seen[-1].content, b'{"resume_id": 2}')


if __name__ == "__main__":
    unittest.main()
