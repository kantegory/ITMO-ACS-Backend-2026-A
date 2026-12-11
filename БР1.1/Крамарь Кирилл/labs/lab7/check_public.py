"""Smoke test of the public lab API. Uses a disposable account and checks status codes."""
import json
import os
import secrets
import subprocess
import sys

import local_checks

local = '--local-recovery' in sys.argv[2:]
cloud = '--cloud-recovery' in sys.argv[2:]
if local or cloud:
    local_checks.require_cluster('k3d-recipes-vk' if cloud else 'k3d-itmo-lr7')

base = sys.argv[1].rstrip('/')
interface = os.environ.get('LAB_INTERFACE')
token = None

def request(method, path, status, data=None, authenticated=False):
    args = ['curl', '--noproxy', '*', '--silent', '--show-error', '--max-time', '20',
            '--write-out', '\n%{http_code}', '--request', method]
    if interface:
        args += ['--interface', interface]
    if authenticated:
        args += ['--header', '@-']
    if data is not None:
        args += ['--header', 'Content-Type: application/json', '--data-binary', json.dumps(data)]
    result = subprocess.check_output(args + [base + path], text=True,
                    input=('Authorization: Bearer ' + token + '\n') if authenticated else '')
    body, code = result.rsplit('\n', 1)
    print(f'{method} {path}  {code}', flush=True)
    if int(code) != status:
        raise RuntimeError(f'Expected {status} for {path}')
    return body

request('GET','/',302)
assert json.loads(request('GET','/health',200))['status']=='ok'
request('GET','/docs/public/',200)
assert '/openapi/public.yaml' in request('GET','/docs/public/swagger-ui-init.js',200)
assert '/api/v1' in request('GET','/openapi/public.yaml',200)
request('GET','/openapi/internal.yaml',404)
user={'username':'lab7_'+secrets.token_hex(4),'password':secrets.token_urlsafe(20)}
request('POST','/api/v1/auth/register',201,dict(user,email=user['username']+'@example.test'))
token=json.loads(request('POST','/api/v1/auth/login',200,user))['accessToken']
recipe={'title':'Учебные блины','description':'Тест ЛР7','categoryId':1,'difficultyId':1,'cookingTimeMinutes':15,'servings':2,'ingredients':[{'ingredientId':1,'quantity':100,'unit':'г'}],'steps':[{'stepNumber':1,'description':'Смешать ингредиенты.'}],'media':[]}
rid=int(json.loads(request('POST','/api/v1/recipes',201,recipe,True))['id'])
path=f'/api/v1/recipes/{rid}'
request('GET',path,401)
assert json.loads(request('GET',path,200,authenticated=True))['title']==recipe['title']
request('POST',path+'/like',201,{},True)
if local or cloud:
    assert local_checks.likes(rid) == 1
    before = local_checks.counters()
request('DELETE',path,204,authenticated=True)
request('GET',path,404,authenticated=True)

if local or cloud:
    local_checks.verify_delivery(rid, before)
    persisted = json.loads(request('POST','/api/v1/recipes',201,recipe,True))['id']
    local_checks.replace_ready_pod('recipe-db')
    local_checks.replace_ready_pod('api-gateway')
    result = json.loads(request('GET',f'/api/v1/recipes/{persisted}',200,authenticated=True))
    assert result['id'] == persisted and result['title'] == recipe['title']
    print(f'Read saved recipe {persisted} after both replacements')
    request('DELETE',f'/api/v1/recipes/{persisted}',204,authenticated=True)
