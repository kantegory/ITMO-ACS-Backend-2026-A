import subprocess as sp,json,pathlib
ns='carpetshop-lab8'
def k(*args,data=None):
 return sp.check_output(['sudo','-n','kubectl','-n',ns,*args],input=data).decode().strip()
def guard():
 assert int(open('/proc/meminfo').read().split('MemAvailable:')[1].split()[0])>550*1024
 assert not k('get','hpa','-o','name')
 sp.run(['curl','-fsS','--max-time','3','-o','/dev/null','http://127.0.0.1/api/v1/carpets'],check=True)
guard()
path='/app/services/cart-service/src/controllers/cart.controller.ts'
src=k('exec','deploy/cart-service','--','cat',path)
if 'ON CONFLICT (user_id)' not in src:
 start=src.index('    let cart = await cartRepo.findOne')
 end=src.index('\n}',start)
 src=src[:start]+"""    const where = { user_id: userId };
    const existing = await cartRepo.findOne({ where });
    if (existing) return existing;
    // Read again in a separate statement after a concurrent insert commits.
    await cartRepo.query(
        'INSERT INTO cart (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING',
        [userId],
    );
    return cartRepo.findOneByOrFail(where);"""+src[end:]
 start=src.index('        const itemRepo',src.index('async addItem('))
 end=src.index('        return await buildCartRead',start)
 src=src[:start]+'''        const rows = await dataSource.query(
            `INSERT INTO cart_item ("cartId", carpet_id, quantity)
             VALUES ($1, $2, $3)
             ON CONFLICT ("cartId", carpet_id) DO UPDATE
             SET quantity = cart_item.quantity + EXCLUDED.quantity
             WHERE cart_item.quantity <= $4 - EXCLUDED.quantity
             RETURNING id`,
            [cart.id, dto.carpet_id, dto.quantity, carpet.stock],
        );
        if (!rows.length) throw new BadRequestError('Not enough stock');

'''+src[end:]
assert 'ON CONFLICT ("cartId", carpet_id)' in src
reference=pathlib.Path(__file__).with_name('cart.controller.ts')
if reference.exists() and src.strip()!=reference.read_text(encoding='utf8').strip():
 raise RuntimeError('Controller differs from validated lab8 source')
cm='cart-atomic-v1'
if not k('get','cm',cm,'--ignore-not-found','-o','name'):
 print(k('create','configmap',cm,'--from-file=cart.controller.ts=/dev/stdin',data=src.encode()))
assert json.loads(k('get','cm',cm,'-ojson'))['data']['cart.controller.ts']==src
# CPU request, memory request, CPU limit, memory limit
plan={'cart-service':(30,88,100,128),'order-service':(25,88,90,128),'identity-service':(30,88,90,128),'review-service':(35,80,110,128),'catalog-service':(60,96,170,144),'db':(60,104,180,160)}
for name,(cpu,mem,limit,cap) in plan.items():
 guard()
 obj=('sts/' if name=='db' else 'deploy/')+name
 old=json.loads(k('get',obj,'-ojson'))
 assert old['spec']['replicas']==1
 c=dict(name=name,resources=dict(requests=dict(cpu=f'{cpu}m',memory=f'{mem}Mi'),limits=dict(cpu=f'{limit}m',memory=f'{cap}Mi')))
 p=dict(containers=[c])
 if name=='cart-service':
  p['volumes']=[dict(name='atomic',configMap=dict(name=cm))]
  c['volumeMounts']=[dict(name='atomic',mountPath=path,subPath='cart.controller.ts',readOnly=True)]
 patch=json.dumps(dict(spec=dict(template=dict(spec=p))))
 print(k('patch',obj,'--type=strategic','-p',patch),flush=True)
 try:
  print(k('rollout','status',obj,'--timeout=165s')[-100:],flush=True)
  guard()
  if name=='cart-service':sp.run(['python3','race.py'],check=True)
 except Exception:
  if old['metadata']['generation']!=json.loads(k('get',obj,'-ojson'))['metadata']['generation']:
   print(k('rollout','undo',obj))
  raise
print('TUNED')

