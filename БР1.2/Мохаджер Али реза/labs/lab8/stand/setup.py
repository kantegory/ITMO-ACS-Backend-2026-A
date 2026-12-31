import json,subprocess as sp,secrets,time
ns='carpetshop-lab8'
def k(*args,data=None,namespace=ns):
 return sp.check_output(['sudo','-n','kubectl','-n',namespace,*args],input=data)
def source(kind,n):
 return json.loads(k('get',kind,n,'-ojson',namespace='carpetshop'))
def create(kind,n,version='v1',**fields):
 obj=dict(apiVersion=version,kind=kind,metadata=dict(name=n),**fields)
 print(k('create','-f','-',data=json.dumps(obj).encode()).decode().strip(),flush=True)
def guard():
 avail=int(open('/proc/meminfo').read().split('MemAvailable:')[1].split()[0])//1024
 print('Available MiB',avail,flush=True)
 if avail<540: raise RuntimeError('low memory')
 sp.run(['curl','-fsS','--max-time','4','-o','/dev/null','http://127.0.0.1/api/v1/carpets'],check=True)
guard()
create('Namespace',ns)
create('ResourceQuota','budget',spec={'hard':{'requests.cpu':'550m','limits.cpu':'900m','limits.memory':'1050Mi','pods':'8','services.nodeports':'0','services.loadbalancers':'0','requests.storage':'2Gi'}})
peer={'podSelector':{}}
dns={'namespaceSelector':{'matchLabels':{'kubernetes.io/metadata.name':'kube-system'}},'podSelector':{'matchLabels':{'k8s-app':'kube-dns'}}}
create('NetworkPolicy','internal-only','networking.k8s.io/v1',spec={'podSelector':{},'policyTypes':['Ingress','Egress'],'ingress':[{'from':[peer]}],'egress':[{'to':[peer]},{'to':[dns],'ports':[{'port':53,'protocol':x} for x in ['UDP','TCP']]}]})
pw=lambda:secrets.token_hex(24)
def secret(n,**data):create('Secret',n+'-auth',stringData=data)
secret('db',POSTGRES_PASSWORD=pw())
mq=pw()
secret('broker',RABBITMQ_DEFAULT_USER='shop',RABBITMQ_DEFAULT_PASS=mq)
common=dict(JWT_SECRET_KEY=pw(),SERVICE_KEY=pw())
names='identity catalog cart order review'.split()
sql=''
for name in names:
 n=name+'-service'
 data=source('cm',n)['data']
 assert data['DB_HOST']=='db' and data['DB_USER']==name+'_app' and data['DB_NAME']==name+'_db'
 data['INIT_ADMIN']='false'
 create('ConfigMap',n,data=data)
 password=pw()
 sql+=f"CREATE ROLE {name}_app LOGIN PASSWORD '{password}'; CREATE DATABASE {name}_db OWNER {name}_app; REVOKE CONNECT ON DATABASE {name}_db FROM PUBLIC;\n"
 env=dict(common,DB_PASSWORD=password)
 if name in ['cart','order']:env['RABBITMQ_URL']='amqp://shop:'+mq+'@rabbitmq:5672'
 secret(n,**env)
create('ConfigMap','gateway-config',data=source('cm','gateway-config')['data'])
apps=[x+'-service' for x in names]+['api-gateway']
for n in ['db','rabbitmq']+apps:
 svc=source('svc',n)['spec']
 spec=dict(selector=dict(app=n),ports=svc['ports'],type='ClusterIP')
 if n in ['db','rabbitmq']:spec.update(clusterIP='None')
 create('Service',n,spec=spec)
def start(n):
 guard()
 db=n in ['db','rabbitmq']
 kind='StatefulSet' if db else 'Deployment'
 orig=source(kind,n)['spec']
 p=orig['template']['spec']
 c=p['containers'][0]
 assert len(p['containers'])==1 and c['name']==n and not p.get('hostNetwork')
 c['imagePullPolicy']='Never'
 cpu,mem,limit,cap={'db':(65,96,135,160),'rabbitmq':(60,120,120,192),'api-gateway':(10,12,40,24)}.get(n,(50,88,115,128))
 c['resources']=dict(requests=dict(cpu=f'{cpu}m',memory=f'{mem}Mi'),limits=dict(cpu=f'{limit}m',memory=f'{cap}Mi'))
 if n=='db':c['args']=['postgres','-c','shared_buffers=24MB','-c','max_connections=65','-c','work_mem=1MB']
 if n in apps[:-1]:
  p.pop('volumes',None)
  c.pop('volumeMounts',None)
  c['env']=[dict(name='NODE_OPTIONS',value='--max-old-space-size=72')]
 p['automountServiceAccountToken']=False
 labels=dict(app=n)
 spec=dict(replicas=1,selector=dict(matchLabels=labels),template=dict(metadata=dict(labels=labels),spec=p))
 if db:
  spec.update(serviceName=n,volumeClaimTemplates=[dict(metadata=dict(name='data'),spec=dict(storageClassName='local-path',accessModes=['ReadWriteOnce'],resources=dict(requests=dict(storage='1Gi'))))])
 else:spec.update(strategy=dict(type='Recreate'))
 create(kind,n,'apps/v1',spec=spec)
 print(k('rollout','status',kind+'/'+n,'--timeout=150s').decode()[-100:],flush=True)
start('db')
k('exec','-i','db-0','--','psql','-v','ON_ERROR_STOP=1','-U','postgres',data=sql.encode())
start('rabbitmq')
for n in apps:start(n)
guard()
print('LAB8_READY')

