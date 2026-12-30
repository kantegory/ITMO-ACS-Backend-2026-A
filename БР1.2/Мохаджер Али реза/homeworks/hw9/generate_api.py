"""Generate OpenAPI from the HW9 inventory and HW8 controller DTOs."""
import json, re, sys, shutil
from pathlib import Path
import yaml

root = Path(__file__).resolve().parent
sys.path.insert(0, str(root / '.docdeps'))
from openapi_spec_validator import validate

app = root / '../hw8/app'
out = root / 'docs/api'
out.mkdir(parents=True, exist_ok=True)
routes = json.loads((root/'endpoints.json').read_text('utf8'))['routes']
labels = """Регистрация|Вход|Мой профиль|Изменить профиль|Удалить свой аккаунт|Список пользователей|Пользователь по ID|Удалить пользователя|Изменить роль|Профиль для сервиса|Проверить существование пользователя|Проверка Identity
Категории|Создать категорию|Категория по ID|Изменить категорию|Удалить категорию|Поиск ковров|Создать ковёр|Карточка ковра|Изменить ковёр|Удалить ковёр|Изображения ковра|Добавить изображение|Удалить изображение|Ковёр для сервиса|Ковры по списку ID|Зарезервировать остатки|Снять резерв|Проверка Catalog
Моя корзина|Добавить товар|Изменить количество|Удалить позицию и вернуть корзину|Очистить корзину|Корзина клиента|Очистить корзину клиента|Проверка Cart
Оформить заказ из корзины|Детали заказа|Отменить заказ|Мои заказы|Все заказы|Изменить статус заказа|Заказы клиента|Проверить покупку|Проверка Order
Отзывы о ковре|Оставить отзыв|Изменить отзыв|Удалить отзыв|Мои отзывы|Отзывы клиента|Рейтинги по списку ID|Рейтинг ковра|Проверка Review|Проверка шлюза""".replace('\n','|').split('|')
assert len(labels) == len(routes) == 57
inventory = [r['service']+' '+r['method']+' '+r['openapi'] for r in routes]
if inventory != (root/'contract-routes.txt').read_text('utf8').splitlines():
    raise ValueError('Route order changed. Review mappings before updating contract-routes.txt.')
def obj(**fields):
    return dict(type='object', properties=fields)
def arr(item):
    return dict(type='array', items=item)
def ref(name):
    return {'$ref':'#/components/schemas/'+name}
def content(schema):
    return {'application/json':dict(schema=schema)}
s, n, b, f = [dict(type=t) for t in ('string','integer','boolean','number')]
schemas = {}
for file in (app/'services').glob('*/src/controllers/*.ts'):
    for name, body in re.findall(r'class (\w+Dto) \{(.*?)\n}',file.read_text('utf8'),re.S):
        props, required = {}, []
        for decorators, key, optional, typ in re.findall(r'([^;]+?)\s+(\w+)(\??): ([^;]+);',body):
            field = arr(ref('ReserveItemDto')) if typ.endswith('[]') else dict(
                n if '@IsInt' in decorators else f if typ=='number' else b if typ=='boolean' else s)
            for rule, prop in [('Min','minimum'),('Max','maximum'),('MinLength','minLength')]:
                match = re.search('@'+rule+r'\((\d+)\)', decorators)
                if match:
                    field[prop] = int(match[1])
            if '@IsIn(' in decorators:
                field['enum'] = re.findall("'([A-Z]+)'",decorators)
            if key in ('email','password'):
                field['format'] = key
            props[key] = field
            if not optional:
                required.append(key)
        schemas[name] = obj(**props)
        if required:
            schemas[name]['required'] = required
assert len(schemas)==18
schemas['ReleaseDto']['anyOf'] = [dict(required=[k]) for k in ('items','reservation_id')]
schemas.update(
    User=obj(id=n,role=s,first_name=s,last_name=s,email=s),
    Auth=obj(token=s,user=ref('User')), Category=obj(id=n,title=s,is_published=b),
    Carpet=obj(id=n,title=s,price=s,stock=n,shape=s,category=ref('Category')),
    Image=obj(id=n,image_url=s,is_main=b),
    Cart=obj(id=n,items=arr(obj(id=n,quantity=n,carpet=ref('Carpet')))),
    Order=obj(id=n,status=s,address=s), Review=obj(id=n,rating=n,comment=dict(s,nullable=True)),
    Health=obj(status=dict(s,example='ok'),service=s),
    Error=obj(name=s,message=s))
bodies = {0:'Register',1:'Login',3:'UserUpdate',8:'RoleUpdate',13:'CategoryCreate',
          15:'CategoryUpdate',18:'CarpetCreate',20:'CarpetUpdate',23:'CarpetImageCreate',
          27:'Reserve',28:'Release',31:'CartItemCreate',32:'CartItemUpdate',38:'OrderCreate',
          43:'OrderStatusUpdate',48:'ReviewCreate',49:'ReviewUpdate'}
types = {'Auth':[0,1],'User':[2,3,5,6,8,9],'Category':[12,13,14,15],
         'Carpet':[18,19,20,25],'Image':[22,23],'Cart':[30,31,32,33],
         'Order':[38,39,40,41,42,43],'Review':[47,48,49,51,52],'Health':[11,29,37,46,55,56]}
results = {i:ref(t) for t,indices in types.items() for i in indices}
for i in [5,12,22,41,42,47,51,52]:
    results[i] = arr(results[i])
results.update({17:obj(total=n,limit=n,offset=n,items=arr(ref('Carpet'))),
    26:obj(items=arr(ref('Carpet'))),27:obj(reservation_id=s,items=arr(obj(carpet_id=n,quantity=n,price=s))),
    28:obj(released=b),35:obj(cart_id=n,items=arr(ref('ReserveItemDto'))),
    44:obj(total=n,items=arr(ref('Order'))),45:obj(purchased=b),
    54:obj(carpet_id=n,avg_rating=dict(f,nullable=True),count=n)})
results[53] = obj(items=arr(results[54]))
security = dict(Bearer=dict(type='http',scheme='bearer',bearerFormat='JWT'),
                ServiceKey={'type':'apiKey','in':'header','name':'X-Service-Key'})
def operation(i,r):
    method, path, access = r['method'],r['openapi'],r['access']
    op = dict(summary=labels[i],tags=[r['service']],description='Доступ — '+access+'.',
              operationId=method.lower()+'_'+re.sub(r'[{}]','',path[1:].replace('/','_').replace('-','_')),
              parameters=[],responses={})
    def param(key, schema, place='query', required=False):
        op['parameters'].append({'name':key,'in':place,'required':required,'schema':schema})
    for key in re.findall(r'{(\w+)}',path):
        param(key,n,'path',True)
    if i in (5,17,42,44,47):
        param('limit',dict(n,default=20 if i in (17,47) else 50))
        param('offset',dict(n,default=0))
    if i==17:
        for k,v in dict(category_id=n,shape=schemas['CarpetCreateDto']['properties']['shape'],
                        material=s,color=s,is_handmade=b,price_min=f,price_max=f).items():
            param(k,v)
    if i==42:
        param('status',schemas['OrderStatusUpdateDto']['properties']['status'])
    if i in (26,53):
        param('ids',dict(s,example='1,2'),required=True)
    if i==45:
        for k in ('userId','carpetId'):
            param(k,n,required=True)
    if i in bodies:
        op['requestBody']=dict(required=True,content=content(ref(bodies[i]+'Dto')))
        if i==0:
            op['requestBody']['content']['application/json']['example']=dict(first_name='Anna',last_name='Demo',email='anna@example.com',password='ExampleOnly42')
    if method=='DELETE' and i!=33:
        op['responses']['204']=dict(description='Выполнено, без тела ответа')
    elif method=='HEAD':
        op['responses']['200']=dict(description='Пользователь существует. Тело ответа пустое.')
        op['responses']['404']=dict(description='Пользователь не найден')
    else:
        op['responses']['200']=dict(description=labels[i],content=content(results[i]))
    errors=set()
    if access.startswith('JWT'):
        op['security']=[dict(Bearer=[])]
        errors.update((401,403))
    if access=='X-Service-Key':
        op['security']=[dict(ServiceKey=[])]
        errors.add(403)
    if i in bodies or i in (14,40):
        errors.add(400)
    if i in (4,6,7,8,9,16,19,20,21,22,23,24,25,27,31,32,33,35,39,40,43,47,48,49,50):
        errors.add(404)
    for code in sorted(errors):
        err=dict(description={400:'Некорректные данные',401:'Требуется действующий JWT',
                              403:'Недостаточно прав, JWT недействителен или истёк, либо неверен ключ сервиса',404:'Ресурс не найден'}[code])
        if method!='HEAD':
            err['content']=content(ref('Error'))
            if i in (4,7) and code==404:
                err['content']['application/json']['example']=dict(name='NotFoundError',message='User not found')
        op['responses'][str(code)]=err
    return op

class Dumper(yaml.SafeDumper):
    def ignore_aliases(self,data):
        return True

services = list(dict.fromkeys(r['service'] for r in routes))
urls = []
for name in ['public']+services:
    paths = {}
    for i, r in enumerate(routes):
        if not (r['scope']=='api' if name=='public' else r['service']==name):
            continue
        path = paths.setdefault(r['openapi'],{})
        assert r['method'].lower() not in path
        path[r['method'].lower()] = operation(i,r)
        port = r['port']
    count = sum(map(len,paths.values()))
    if name=='public':
        assert count==38
    used={}
    while True:
        names=set(re.findall(r'#/components/schemas/(\w+)',json.dumps([paths,used])))
        if names==set(used):
            break
        used={k:schemas[k] for k in sorted(names)}
    title='Публичный API' if name=='public' else name
    url='/' if name=='public' else f'http://127.0.0.1:{port}'
    doc=dict(openapi='3.0.3',info=dict(title='CarpetShop · '+title,version='1.0.0',
             description='Локальный стенд. Схемы ответов показывают основные поля.'),
             servers=[dict(url=url)],paths=paths,components=dict(schemas=used,
             securitySchemes={k:v for k,v in security.items() if '"'+k+'"' in json.dumps(paths)}))
    target=out/(name+'.yaml')
    target.write_text(yaml.dump(doc,Dumper=Dumper,allow_unicode=True,sort_keys=False),encoding='utf8')
    validate(yaml.safe_load(target.read_text('utf8')))
    print(name,count,'OK')
    urls.append(dict(name=title+' · '+str(count),url='../api/'+target.name))

ui=out.parent/'swagger'
ui.mkdir(exist_ok=True)
for file in ['swagger-ui.css','swagger-ui-bundle.js','LICENSE','swagger-ui-bundle.js.LICENSE.txt']:
    shutil.copyfile(root/'.docui/node_modules/swagger-ui-dist'/file,ui/file)
(ui/'index.html').write_text('''<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>CarpetShop · Swagger UI</title><link rel="stylesheet" href="swagger-ui.css">
<body style="margin:0"><header style="padding:18px;background:#132c40;color:white;font:16px system-ui">
<a href="../" style="color:white">← CarpetShop</a>　 Контракт
<select id="spec" style="padding:7px"></select>　 <span id="mode"></span></header>
<div id="api"></div><script src="swagger-ui-bundle.js"></script>
<script>const specs='''+json.dumps(urls,ensure_ascii=False)+''';
const select=document.getElementById("spec");
specs.forEach(x=>select.add(new Option(x.name,x.url)));
function show(){
const live = select.selectedIndex===0 && ['127.0.0.1','localhost'].includes(location.hostname) && location.port==='18919';
document.getElementById('mode').textContent=live?'Локальный стенд · Try it out':'Только просмотр';
document.getElementById('api').replaceChildren();
SwaggerUIBundle({dom_id:"#api",url:select.value,validatorUrl:null,
supportedSubmitMethods:live?['get','post','patch','delete']:[],
requestInterceptor:req=>{
  const u=new URL(req.url,location.href);
  if(u.origin!==location.origin) throw Error("Запрос вне стенда");
  if(u.pathname.startsWith('/api/v1/') && live) req.headers['X-HW9-Demo']='swagger';
  else if(!u.pathname.startsWith('/api/')) throw Error('Недоступный маршрут');
  return req;
},filter:true,docExpansion:"list",persistAuthorization:false}); }
select.onchange=show; show();</script></body></html>''',encoding='utf8')
