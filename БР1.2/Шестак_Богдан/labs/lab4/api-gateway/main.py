import os
import asyncio
import httpx
from fastapi import FastAPI, Request, Response, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.utils import get_openapi
from openapi_merge import merge_schemas

app = FastAPI(title="Сайт для поиска работы", version="1.0.0", openapi_url=None)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

AUTH_SERVICE    = os.getenv("AUTH_SERVICE_URL",    "http://auth-service:8001")
VACANCY_SERVICE = os.getenv("VACANCY_SERVICE_URL", "http://vacancy-service:8002")
RESUME_SERVICE  = os.getenv("RESUME_SERVICE_URL",  "http://resume-service:8003")
APP_SERVICE     = os.getenv("APP_SERVICE_URL",     "http://application-service:8004")


@app.get("/openapi.json", include_in_schema=False)
async def public_openapi():
    services = {
        "auth": AUTH_SERVICE,
        "vacancy": VACANCY_SERVICE,
        "resume": RESUME_SERVICE,
        "application": APP_SERVICE,
    }

    async with httpx.AsyncClient(timeout=10.0) as client:
        async def load(name, url):
            try:
                response = await client.get(url + "/openapi.json")
                response.raise_for_status()
                return name, response.json()
            except (httpx.HTTPError, ValueError) as error:
                raise HTTPException(503, f"Cannot load API documentation: {name}") from error

        documents = dict(await asyncio.gather(*(load(name, url) for name, url in services.items())))

    base = get_openapi(title=app.title, version=app.version, routes=app.routes)
    return merge_schemas(base, documents)


@app.get("/docs", include_in_schema=False)
async def docs():
    from fastapi.openapi.docs import get_swagger_ui_html
    return get_swagger_ui_html(openapi_url="/openapi.json", title=app.title)

# Order matters — more specific prefixes first
ROUTES = [
    ("/auth",         AUTH_SERVICE),
    ("/users",        AUTH_SERVICE),
    ("/skills",       VACANCY_SERVICE),
    ("/companies",    VACANCY_SERVICE),
    ("/vacancies",    VACANCY_SERVICE),    # /vacancies/{id}/apply and /vacancies/{id}/applications → app-service handled below
    ("/resumes",      RESUME_SERVICE),
    ("/applications", APP_SERVICE),
]

# Routes that belong to application-service despite /vacancies prefix
APP_SERVICE_PATTERNS = ["/apply", "/applications"]


def resolve(path: str) -> str:
    # application-service handles /vacancies/{id}/apply and /vacancies/{id}/applications
    if path.startswith("/vacancies/"):
        for pattern in APP_SERVICE_PATTERNS:
            if pattern in path:
                return APP_SERVICE + path

    for prefix, target in ROUTES:
        if path == prefix or path.startswith(prefix + "/"):
            return target + path

    raise HTTPException(status_code=404, detail="Route not found")


@app.get("/health")
def health():
    return {"status": "ok", "service": "api-gateway"}


@app.api_route("/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
async def proxy(path: str, request: Request):
    target_url = resolve("/" + path)
    body = await request.body()
    headers = {k: v for k, v in request.headers.items() if k.lower() not in ("host", "content-length")}

    async with httpx.AsyncClient() as client:
        try:
            resp = await client.request(
                method=request.method,
                url=target_url,
                params=request.query_params.multi_items(),
                headers=headers,
                content=body,
                timeout=15.0,
            )
        except httpx.RequestError as e:
            raise HTTPException(status_code=503, detail=f"Upstream error: {str(e)}")

    return Response(
        content=resp.content,
        status_code=resp.status_code,
        headers={k: v for k, v in resp.headers.items() if k.lower() not in (
            "transfer-encoding", "content-encoding", "content-length", "connection"
        )},
        media_type=resp.headers.get("content-type"),
    )
