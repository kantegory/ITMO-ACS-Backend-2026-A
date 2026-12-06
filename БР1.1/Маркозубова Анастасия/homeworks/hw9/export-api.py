import json,re,sys
from pathlib import Path
from urllib.request import urlopen
root=Path(__file__).parent
base=sys.argv[1]
services=['auth','profile','resume','vacancy','application','reference']
specs=root/'docs'/'openapi'
specs.mkdir(parents=True,exist_ok=True)
folders=[]
get_paths={'profile':'/api/companies/','resume':'/api/resumes/','vacancy':'/api/vacancies/','reference':'/api/industries/'}
for service in services:
    address=f'{base}/{service}/docs/swagger-ui-init.js'
    js=urlopen(address,timeout=10).read().decode()
    spec,_=json.JSONDecoder().raw_decode(js[re.search(r'"swaggerDoc"\s*:\s*',js).end():])
    assert spec.get('openapi') and spec.get('paths'), service
    (specs/f'{service}.json').write_text(json.dumps(spec,ensure_ascii=False,indent=2),encoding='utf-8')
    path=get_paths.get(service,'/docs/')
    addr=f'/{service}{path}'
    request={'method':'GET','url':'{{base_url}}'+addr,'description':'Проверка рабочего маршрута '+addr}
    with urlopen(base+addr,timeout=10) as response:
        body=response.read().decode()
        item={'name':'Чтение '+service,'request':request}
        if path!='/docs/':
            json.loads(body)
            item['response']=[{'name':'Успешный ответ стенда','originalRequest':request,'status':'OK','code':200,'body':body,'header':[{'key':'Content-Type','value':'application/json'}]}]
    folders.append({'name':service,'item':[item]})
    print(service,len(spec['paths']),response.status)
def auth_item(name,path,body,capture=False):
    item={'name':name,'request':{'method':'POST','header':[{'key':'Content-Type','value':'application/json'}],
          'url':'{{base_url}}/auth/api/auth/'+path,'body':{'mode':'raw','raw':json.dumps(body)}}}
    if capture:
        item['event']=[{'listen':'test','script':{'type':'text/javascript','exec':[
          'pm.test("Получен токен", () => pm.expect(pm.response.json().accessToken).to.be.a("string"));',
          'if (pm.response.code === 200) pm.environment.set("access_token", pm.response.json().accessToken);']}}]
    return item
credentials={'email':'{{demo_email}}','password':'{{demo_password}}'}
folders[-1]['item'].append({'name':'Список специализаций','request':{'method':'GET','url':'{{base_url}}/reference/api/specializations/'}})
folders.append({'name':'Сценарий соискателя','item':[
    auth_item('Регистрация','register',{**credentials,'role':'seeker'}),
    auth_item('Вход','login',credentials,True),
    {'name':'Чтение отраслей','request':{'method':'GET','url':'{{base_url}}/reference/api/industries/'}}]})
def write(name,obj):
    (root/name).write_text(json.dumps(obj,ensure_ascii=False,indent=2),encoding='utf-8')
write('Postman.collection.json',{'info':{'name':'Портал вакансий','description':'Запросы к шести сервисам через nginx. Регистрация сценария создаёт учебную запись.','schema':'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'},'item':folders})
for label,url in [('Kubernetes','http://127.0.0.1:18087'),('Compose','http://127.0.0.1')]:
    write('Postman.'+label+'.environment.json',{'name':label,'values':[{'key':k,'value':v,'enabled':True} for k,v in {'base_url':url,'demo_email':'','demo_password':'','access_token':''}.items()], '_postman_variable_scope':'environment'})
