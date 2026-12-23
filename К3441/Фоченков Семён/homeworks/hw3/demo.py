"""Local training API. One process, synthetic data, no shell or remote calls."""
import os
import secrets
from datetime import datetime, timezone
from typing import Annotated, Literal
from fastapi import FastAPI, Depends, HTTPException, Query
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, Field

class Error(BaseModel):
    detail: str

class Task(BaseModel):
    script: str = Field(min_length=1, max_length=100)
    job_desc: str = Field(min_length=1, max_length=80)

class Stage(BaseModel):
    jobs: list[Task] = Field(min_length=1, max_length=8)

class Config(BaseModel):
    stages: list[Stage] = Field(min_length=1, max_length=8)
    proceed_on_failure: bool = False

class Request(BaseModel):
    custom_pipeline: Config

class Accepted(BaseModel):
    pipeline_id: int
    stages_count: int
    status: str = "Pipeline started"

class Job(BaseModel):
    name: str
    stage_index: int
    status: str

class Pipeline(BaseModel):
    id: int
    name: str
    date_created: datetime
    status: Literal["running", "stopped"]
    pipeline_type: str = "custom"
    jobs: list[Job]

class Page(BaseModel):
    items: list[Pipeline]
    total: int
    page: int
    size: int
    pages: int

class Result(BaseModel):
    status: str

auth = HTTPBearer(auto_error=False)

def authorize(token: HTTPAuthorizationCredentials | None = Depends(auth)):
    expected = os.environ.get("DEMO_TOKEN")
    if not token or not expected or not secrets.compare_digest(token.credentials.encode(),expected.encode()):
        raise HTTPException(401, "Unauthorized")

missing = {404: dict(model=Error,description="Запуск не найден")}
app = FastAPI(title="Диспетчер задач",version="1.0.0",dependencies=[Depends(authorize)],
              description="Учебный контракт. Команды не исполняются.",
              responses={401:dict(model=Error,description="Нужен токен стенда")})
runs: dict[int, Pipeline] = {}

@app.post("/jobs/run-custom-jobs", summary="Создать запуск")
async def create(body: Request) -> Accepted:
    stages = body.custom_pipeline.stages
    key = len(runs)+1
    jobs = [Job(name=t.job_desc,stage_index=i,status="running" if not i else "waiting")
            for i,stage in enumerate(stages) for t in stage.jobs]
    runs[key] = Pipeline(id=key,name=f"run-{key}",date_created=datetime.now(timezone.utc),
                        status="running",jobs=jobs)
    return Accepted(pipeline_id=key,stages_count=len(stages))

@app.get("/pipeline/get_all_pipelines", summary="Получить страницу запусков")
async def listing(page: Annotated[int, Query(ge=1)]=1,
                  size: Annotated[int, Query(ge=1, le=100)]=10) -> Page:
    total=len(runs)
    start=total-(page-1)*size
    return Page(items=[runs[k] for k in range(start,max(0,start-size),-1)],total=total,
                page=page,size=size,pages=(total+size-1)//size)

@app.get("/pipeline/get_pipeline/{pipeline_id}",responses=missing,summary="Прочитать карточку")
async def detail(pipeline_id: int) -> Pipeline:
    if pipeline_id not in runs:
        raise HTTPException(404,"Not found")
    return runs[pipeline_id]

@app.delete("/pipeline/stop_pipeline",responses=missing,summary="Остановить запуск")
async def stop(pipeline_id: int) -> Result:
    run=await detail(pipeline_id)
    run.status="stopped"
    for job in run.jobs:
        job.status="stopped"
    return Result(status="stopped")
