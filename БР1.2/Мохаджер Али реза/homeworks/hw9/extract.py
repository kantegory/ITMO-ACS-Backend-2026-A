"""Run with Python 3.10+ from any directory. Reads the sibling hw8 snapshot only."""
from pathlib import Path
import re, json, collections
out=Path(__file__).resolve().parent
app=out.parent/'hw8/app'
def read(p): return (app/p).read_text(encoding='utf-8')
ng=read('docker/nginx/default.conf')
hosts={u:(s,int(port)) for u,s,port in re.findall(r'upstream (\w+)\s*\{\s*server ([\w-]+):(\d+);',ng)}
rules=re.findall(r'location\s+(~\s+)?(\S+)\s*\{\s*proxy_pass http://(\w+);',ng)
assert len(hosts)==5 and len(rules)==11
def route(path):
    pref=[(len(p),u) for r,p,u in rules if not r and path.startswith(p)]
    for r,p,u in rules:
        if r and re.search(p,path): return u
    return max(pref)[1] if pref else None
shared='services/shared/src/create-service-app.ts'
assert "app.get('/health'" in read(shared) and 'location = /health' in ng
rows=[]
def add(service,port,method,path,auth,file,line):
    proxy=route(path)
    scope='health' if path=='/health' else 'internal' if path.startswith('/internal/') else 'api'
    if scope=='api': assert proxy and hosts[proxy][0]==service,(path,proxy,service)
    else: assert not proxy
    rows.append(dict(service=service,port=port,method=method,path=path,openapi=re.sub(r':(\w+)',r'{\1}',path),scope=scope,access=auth,upstream=proxy,source=str(file),line=line))
for service,port in sorted(hosts.values(),key=lambda x:x[1]):
    base=Path('services')/service/'src'
    main=read(base/'app.ts')
    for kind,prefix in [('controllers','/api/v1'),('internalControllers','/internal/v1')]:
        names=re.search(r'\b'+kind+r':\s*\[([^]]+)\]',main)[1]
        for name in filter(None,map(str.strip,names.split(','))):
            file=base/(re.search(r"import "+name+r" from '([^']+)'",main)[1]+'.ts')
            src=read(file)
            root=re.search(r"baseRoute:\s*'([^']+)'",src)
            assert root or '@JsonController()' in src
            hits=list(re.finditer(r"^\s*@(Get|Post|Put|Delete|Patch|Head|Options)\('([^']*)'\)",src,re.M))
            assert hits and len(hits)==len(re.findall(r'@(?:Get|Post|Put|Delete|Patch|Head|Options)\(',src))
            for i,m in enumerate(hits):
                block=src[m.end():hits[i+1].start() if i+1<len(hits) else None]
                auth='X-Service-Key' if '@UseBefore(serviceKey)' in block else 'JWT ADMIN' if 'requireAdmin' in block else 'JWT' if '@UseBefore(authMiddleware)' in block else 'Без токена'
                if 'assertAdminOrOwner(' in block: auth+=' (владелец или ADMIN)'
                assert (kind=='internalControllers')==(auth=='X-Service-Key')
                add(service,port,m[1].upper(),prefix+(root[1] if root else '')+m[2],auth,file.as_posix(),src.count('\n',0,m.start(1))+1)
    add(service,port,'GET','/health','Без токена',shared,read(shared).split("app.get('/health'")[0].count('\n')+1)
add('api-gateway',80,'GET','/health','Без токена','docker/nginx/default.conf',ng.split('location = /health')[0].count('\n')+1)
api=[r for r in rows if r['scope']=='api']
assert len(set((r['method'],re.sub(r':\w+',':id',r['path'])) for r in api))==len(api)
assert len(set((r['service'],r['path'],r['method']) for r in rows))==len(rows)
data={'routes':rows,'gateway':[dict(match='regex' if r else 'prefix',pattern=p,upstream=u,service=hosts[u][0]) for r,p,u in rules]}
(out/'endpoints.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
md=['# ДЗ9. Карта HTTP API CarpetShop','', 'Источник — [код ДЗ8](../hw8/app/) на момент создания ветки hw9 (34c549c). Статический анализ зарегистрированных контроллеров и middleware. Единица учёта — метод и путь в конкретном компоненте. Автоматические HEAD и OPTIONS не включены. Явный HEAD учтён.','', '## Состав API','','| Компонент | Порт | Через шлюз | Внутренние | Health |','|---|---:|---:|---:|---:|']
for service,port in list(sorted(hosts.values(),key=lambda x:x[1]))+[('api-gateway',80)]:
    c=collections.Counter(r['scope'] for r in rows if r['service']==service)
    md.append(f"| {service} | {port} | {c['api']} | {c['internal']} | {c['health']} |")
print(*md[-6:],sep='\n')
md+=['',f"Всего {len(rows)} операций. Шлюз проксирует {len(api)} из них без изменения пути. Локальный GET /health шлюза возвращает собственный ответ NGINX. [Ingress](../hw8/k8s/manifests/04-ingress.yaml) публикует только /api/v1. Внутренние запросы идут напрямую к сервису с X-Service-Key.",'','JWT передаётся в Authorization в формате Bearer. Доступ через шлюз не означает анонимный доступ. Контроль прав показан по middleware и явным проверкам владельца в контроллерах.','', '## Правила [NGINX](../hw8/app/docker/nginx/default.conf)','','Сначала выбирается самый длинный префикс, затем проверяется регулярное выражение для отзывов. Правила проксирования не добавляют новых операций.','','| Тип | Путь | Upstream |','|---|---|---|']
for r,p,u in rules: md.append(f"| {'regex' if r else 'prefix'} | `{p}` | `{u}` |")
for scope,title in [('api','API через шлюз'),('internal','Межсервисные операции'),('health','Проверки готовности HTTP-сервера')]:
    md+=['','## '+title,'','| Сервис | Метод | Путь | Доступ | Код |','|---|---|---|---|---|']
    for r in rows:
        if r['scope']==scope: md.append('| {service} | {method} | '+chr(96)+'{path}'+chr(96)+' | {access} | [L{line}](../hw8/app/{source}#L{line}) |')
        if r['scope']==scope: md[-1]=md[-1].format(**r)
md+=['','## Воспроизведение','','Из каталога hw9 выполните '+chr(96)+'python extract.py'+chr(96)+' (Python 3.10+). Скрипт обновляет этот файл и [JSON](endpoints.json) с путями Express и OpenAPI. Сетевые запросы не выполняются.']
(out/'README.md').write_text('\n'.join(md)+'\n',encoding='utf8')
print(collections.Counter(r['scope'] for r in rows))

md.extend(['','## Документация ДЗ9','','[Postman](postman/README.md) · [OpenAPI](docs/api/public.yaml) · [Запуск Swagger UI и MkDocs](DOCUMENTATION.md)'])
(out/'README.md').write_text('\n'.join(md)+'\n',encoding='utf8')
