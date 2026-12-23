"""Run from the application's root in its test environment with PYTHONPATH=."""
import asyncio, math, secrets, time, csv, sys
from datetime import datetime
from unittest.mock import patch
import httpx
from contextlib import redirect_stdout
from io import StringIO
with redirect_stdout(StringIO()):
    import tests.conftest
    from pydantic import SecretStr
    from app.main import app
    from app.core.config import settings
    from app.routers.deps.db import get_db
    from app.schemas.pagination import Page
    from app.schemas.pipeline import PipelineResponse

rows = [PipelineResponse(id=i, name=f'run-{i}', jobs=[dict(name='score',status='completed')],
        date_created=datetime(2026,1,1),status='completed',pipeline_type='custom') for i in range(1,51)]
pages = {n:Page(items=rows[:n],total=50,page=1,size=n,pages=50//n) for n in (10,50)}
async def fake_query(*args, **kwargs):
    return pages[kwargs['pagination_params'].size]
async def fake_db():
    yield None
async def counts(*args, **kwargs):
    return dict(dau=0,wau=0,mau=0)
async def run():
    key = secrets.token_hex(16)
    settings.service_master_key = SecretStr(key)
    app.dependency_overrides[get_db] = fake_db
    writer = csv.writer(sys.stdout, lineterminator='\n')
    writer.writerow(['repeat','clients','size','n','rps','p95_ms','p99_ms','errors','bytes','cpu_s'])
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app,root_path='/api'),
                                 base_url='http://test',headers={'Authorization':key}) as client:
        async def sample(n, size):
            seq = []
            for i in range(n):
                start = time.perf_counter()
                r = await client.get('/pipeline/get_all_pipelines?page=1&size='+str(size))
                latency = (time.perf_counter()-start)*1000
                ok = r.status_code == 200 and len(r.json()['items']) == size
                seq.append((latency,int(not ok),len(r.content)))
            return seq
        await sample(40,50)
        for rep in range(1,4):
            for clients in (1,8,20):
                for size in ((50,10) if rep%2 else (10,50)):
                    start,cpu = time.perf_counter(),time.process_time()
                    groups = await asyncio.gather(*(sample(400//clients,size) for _ in range(clients)))
                    elapsed,cost = time.perf_counter()-start,time.process_time()-cpu
                    data = sorted(sum(groups,[]))
                    pct = lambda q: round(data[math.ceil(q*len(data))-1][0],2)
                    writer.writerow([rep,clients,size,len(data),round(len(data)/elapsed,1),
                                    pct(.95),pct(.99),sum(x[1] for x in data),data[0][2],round(cost,3)])
        with patch('app.routers.metrics.get_active_user_counts',counts):
            r = await client.get('/metrics')
            print('metrics',r.status_code,file=sys.stderr)
            for line in r.text.splitlines():
                if 'get_all_pipelines' in line and '_total{' in line:
                    print(line.split('{',1)[-1],file=sys.stderr)
            print('anonymous',(await client.get('/metrics',headers={'Authorization':''})).status_code,file=sys.stderr)
if __name__ == '__main__':
    with patch('app.routers.pipeline.crud_pipeline.get_all_pipelines',fake_query):
        asyncio.run(run())
