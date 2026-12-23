"""Interface model used to generate internal OpenAPI."""
from fastapi import FastAPI, HTTPException, Depends
from fastapi.security import HTTPBearer
from pydantic import BaseModel, Field
from typing import Literal

api = FastAPI(title="Сервис исполнения",version="1.0.0",dependencies=[Depends(HTTPBearer())],
              responses={401:{"description":"Отсутствует сервисный токен"}})

class Command(BaseModel):
    pipeline_id: int = Field(gt=0)
    stage_index: int = Field(ge=0)
    task: str = Field(min_length=1)

class State(Command):
    status: Literal["queued","stopped"]

class Problem(BaseModel):
    detail: str

records = {}
missing = {404:dict(model=Problem,description="Нет записи")}
@api.put("/tasks/{key}",summary="Принять команду однократно",
         responses={409:dict(model=Problem,description="Ключ занят другим запросом")})
def accept(key:str,cmd:Command)->State:
    if key in records and records[key].model_dump(exclude={"status"})!=cmd.model_dump():
        raise HTTPException(409,"Key conflict")
    return records.setdefault(key,State(**cmd.model_dump(),status="queued"))

@api.get("/tasks/{key}",responses=missing,summary="Прочитать состояние")
def read(key:str)->State:
    if key not in records:
        raise HTTPException(404,"Not found")
    return records[key]

@api.delete("/tasks/{key}",responses=missing,summary="Отменить команду")
def cancel(key:str)->State:
    record=read(key)
    record.status="stopped"
    return record
