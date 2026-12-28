#!/usr/bin/env python3
import subprocess as sp, json, time, secrets, select
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from datetime import datetime,timezone
K=['sudo','-n','kubectl','-n','carpetshop']
def k(*args):
 return sp.check_output(K+list(args),text=True,timeout=40).strip()
def db(name,sql):
 return k('exec','db-0','--','psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d',name+'_db','-c',sql)
def mq():
 line=next(x for x in k('exec','rabbitmq-0','--','rabbitmqctl','list_queues','name','consumers','messages_ready','messages_unacknowledged').splitlines() if x.startswith('cart.order-events'))
 print('queue consumers ready unacked:',line)
 return line.split()[1:]
tag='lr7-'+secrets.token_hex(5)
token=''
def api(path,payload=None):
 headers={'Content-Type':'application/json'}
 if token: headers['Authorization']='Bearer '+token
 req=Request('http://127.0.0.1/api/v1/'+path+'?test='+tag,data=None if payload is None else json.dumps(payload).encode(),headers=headers)
 try:
  with urlopen(req,timeout=12) as res:
   print(req.get_method(),path,'HTTP',res.status)
   return json.load(res)
 except HTTPError as e:
  print(req.get_method(),path,'HTTP',e.code)
  raise SystemExit(1)
print(datetime.now(timezone.utc).isoformat(),tag)
assert mq()==['1','0','0']
u=api('auth/register',dict(first_name='Lab',last_name='Test',email=tag+'@example.test',password=secrets.token_urlsafe(27)))
token=u['token']
uid=int(u['user']['id'])
print('Customer',uid)
pid=int(db('catalog',f"""WITH c AS (INSERT INTO category(title,is_published) VALUES ('{tag}',true) RETURNING id)
INSERT INTO carpet(title,price,stock,shape,is_published,"categoryId") SELECT '{tag}',1250,1,'RECTANGLE',true,id FROM c RETURNING id"""))
print('Test carpet',pid,'stock=1 price=1250')
api('cart/items',dict(carpet_id=pid,quantity=1))
cart=api('cart')
assert len(cart['items'])==1 and cart['items'][0]['carpet']['id']==pid and cart['total_price']==1250
print('BEFORE cart items=1 total=1250')
js="""
const amqp=require('amqplib');
setTimeout(()=>process.exit(2),45000).unref();
(async()=>{
 const conn=await amqp.connect(process.env.RABBITMQ_URL);
 const ch=await conn.createChannel();
 const {queue}=await ch.assertQueue('',{exclusive:true,autoDelete:true});
 await ch.bindQueue(queue,'carpetshop.events','order.created');
 await ch.consume(queue,async msg=>{
 if(!msg)return;
 const x=JSON.parse(msg.content);
 if(Number(x.userId)!==Number(process.argv[1]))return;
 console.log(JSON.stringify([msg.fields.exchange,msg.fields.routingKey,x.userId,x.orderId]));
 await conn.close()
 },{noAck:true});
 console.log('READY')
})().catch(()=>process.exit(3))
"""
watch=sp.Popen(K+['exec','deploy/order-service','--','node','-e',js,str(uid)],stdout=sp.PIPE,text=True)
def read():
 assert select.select([watch.stdout],[],[],25)[0]
 return watch.stdout.readline().strip()
assert read()=='READY'
print('Temporary observer bound to carpetshop.events / order.created')
order=api('orders',dict(address='Lab7 test only '+tag))
oid=int(order['id'])
print('Order',oid,'customer',uid,'status',order['status'],'total',order['total_price'])
event=json.loads(read())
print('RabbitMQ exchange routing_key user_id order_id:',*event)
assert event==['carpetshop.events','order.created',uid,oid]
assert watch.wait(timeout=15)==0
for _ in range(10):
 cart=api('cart')
 if not cart['items']: break
 time.sleep(1)
print('AFTER cart items=',cart['items'],'total=',cart['total_price'])
assert cart['items']==[] and cart['total_price']==0
row=db('order',f"""SELECT o.id,o.user_id,o.status,o.total_price,i.carpet_id,i.quantity FROM "order" o JOIN order_item i ON i."orderId"=o.id WHERE o.id={oid}""")
print('PostgreSQL order_id|user_id|status|total|carpet_id|quantity')
print(row)
assert row.split('|')[:3]==[str(oid),str(uid),'PENDING'] and float(row.split('|')[3])==1250 and row.split('|')[4:]==[str(pid),'1']
log=f'[cart] cart cleared for user {uid} (order {oid})'
assert log in k('logs','deploy/cart-service','--since=10m')
print(log)
assert mq()==['1','0','0']
assert api('orders/'+str(oid))['id']==oid
print('ORDER_RABBITMQ_OK')
