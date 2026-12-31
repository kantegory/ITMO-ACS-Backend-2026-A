import json,subprocess as sp,concurrent.futures as cf,secrets,urllib.request as u,urllib.error,threading
def lab(*a):
 return sp.check_output(['sudo','-n','kubectl','-n','carpetshop-lab8',*a]).decode().strip()
base='http://'+lab('get','svc','api-gateway','-o','jsonpath={.spec.clusterIP}')+'/api/v1'
client=u.build_opener(u.ProxyHandler({}))
def req(path,method='GET',body=None,token=''):
 r=u.Request(base+path,method=method,data=json.dumps(body).encode() if body else None,headers={'Content-Type':'application/json','Authorization':'Bearer '+token})
 try:
  with client.open(r,timeout=8) as res:return res.status,json.loads(res.read() or '{}')
 except urllib.error.HTTPError as e:return e.code,{}
code,c=req('/carpets')
assert code==200 and c['total']==20 and all(i['title'].startswith('Lab8-') for i in c['items'])
code,user=req('/auth/register','POST',dict(email=secrets.token_hex(8)+'@example.com',password=secrets.token_hex(16)+'A!9',first_name='Race',last_name='Lab'))
assert code==200
t=user['token']
try:
 for path,body in [('/cart',None),('/cart/items',dict(carpet_id=c['items'][0]['id'],quantity=1))]:
  gate=threading.Barrier(6)
  def call(i):
   gate.wait(timeout=5)
   return req(path,'POST' if body else 'GET',body,t)
  with cf.ThreadPoolExecutor(6) as pool:out=list(pool.map(call,range(6)))
  ids={x.get('id') for s,x in out if s==200}
  print(path,[s for s,x in out],len(ids),'cart IDs',flush=True)
  assert all(s==200 for s,x in out) and len(ids)==1 and None not in ids
 code,cart=req('/cart',token=t)
 print('quantity',cart['items'][0]['quantity'])
 assert len(cart['items'])==1 and cart['items'][0]['quantity']==6
finally:
 print('cleanup',req('/users/me','DELETE',token=t)[0])

