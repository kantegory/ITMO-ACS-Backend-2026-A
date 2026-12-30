from pathlib import Path
import gzip, json, csv, html, tempfile, subprocess, os
from datetime import datetime
from collections import Counter, defaultdict
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

base=Path(__file__).resolve().parent/'results'
out=base/'analysis'
out.mkdir(exist_ok=True)
names=['smoke','load','stress','spike','load-initial']
runs={}
codes={}
summaries={}
for name in names:
    folder=base/name
    data=[]
    status=Counter()
    with gzip.open(folder/'metrics.json.gz','rt',encoding='utf8') as stream:
        for line in stream:
            if '"http_req_duration"' not in line: continue
            p=json.loads(line)
            if p['type']!='Point' or p['metric']!='http_req_duration':continue
            d=p['data']
            tags=d['tags']
            status[tags['phase'],tags['status']]+=1
            if tags['phase']=='measure':
                data.append((datetime.fromisoformat(d['time']).timestamp(),tags['name'],d['value'],tags['service'],tags['journey']))
    data.sort()
    runs[name]=[(t-data[0][0],k,v,s,j) for t,k,v,s,j in data]
    codes[name]=status
    m=json.loads((folder/'summary.json').read_text('utf8'))['metrics']
    summaries[name]=m
    assert len(data)==m['shop_requests']['count']
    assert sum(status.values())==m['http_reqs']['count']
    for q in (95,99):
        assert abs(np.percentile([x[2] for x in data],q)-m['shop_ms'][f'p({q})'])<.001
    print(name,len(data),status)
with (out/'endpoints.csv').open('w',encoding='utf8',newline='') as f:
    w=csv.writer(f)
    w.writerow(['profile','service','endpoint','n','median_ms','p95_ms','p99_ms','max_ms'])
    for name,rows in runs.items():
        ops=defaultdict(list)
        for _,k,v,s,_ in rows: ops[s,k].append(v)
        for (s,k),v in sorted(ops.items()):
            w.writerow([name,s,k,len(v),*np.round(np.percentile(v,[50,95,99,100]),3)])
        if name=='load':
            print('services',Counter(x[3] for x in rows))
            for k in ['POST /auth/login','GET /users/me','GET /users/me/orders','POST /orders']:
                print(k,[round(float(np.median([v for t,r,v,_,_ in rows if r==k and i<=t<i+60])),2) for i in range(0,300,60)])
            print('slow',Counter(r for _,r,v,_,_ in rows if v>50))
navy='#16324b'
blue='#245cbc'
teal='#007d73'
orange='#c44c22'
muted='#49637b'
plt.rcParams.update({'font.family':'DejaVu Sans','font.size':11,'text.color':navy,'axes.labelcolor':muted,
 'xtick.color':muted,'ytick.color':muted,'axes.spines.top':False,'axes.spines.right':False,
 'axes.spines.left':False,'axes.spines.bottom':False,'axes.axisbelow':True,'grid.color':'#dce7ec',
 'xtick.major.size':0,'ytick.major.size':0,'svg.fonttype':'path'})
def frame(title,sub,n=1,cols=1):
    fig,ax=plt.subplots(n,cols,figsize=(12,6.8))
    fig.subplots_adjust(top=.79,left=.12,right=.96,bottom=.15,hspace=.44,wspace=.38)
    fig.text(.055,.91,title,fontsize=20,weight='bold')
    fig.text(.055,.852,sub,color=muted,fontsize=12)
    return fig,ax
def save(fig,file,note):
    fig.text(.055,.04,note,color=muted,fontsize=10)
    for ext in ['png','svg']:fig.savefig(out/(file+'.'+ext),dpi=180)
    plt.close(fig)

fig,axs=frame('Поток запросов на локальном стенде','План и фактическое число ответов в секунду по непересекающимся окнам 5 с',3)
plans={'load':([0,300],[65/3]*2),'stress':([0,30,60,120,150,210,240,300,330,360],[10,10,20,20,40,40,60,60,10,10]),'spike':([0,60,65,95,100,180],[10,10,80,80,10,10])}
for a,(name,(x,y)) in zip(axs,plans.items()):
    bins=np.arange(0,x[-1]+1,5)
    h=np.histogram([r[0] for r in runs[name]],bins)[0]/5
    a.stairs(h,bins,color=teal,fill=True,alpha=.36)
    a.stairs(h,bins,color=teal,lw=2,label='Факт')
    a.plot(x,y,'--',color=navy,lw=1.7,label='План')
    a.set(xlim=(0,x[-1]),ylim=(0,max(y)*1.25),xticks=np.arange(0,x[-1]+1,30),ylabel=name.title())
    a.grid(axis='y')
axs[0].legend(loc='lower right',ncol=2,frameon=False)
axs[-1].set_xlabel('Время от первого ответа, с')
save(fig,'01-rps','Верхняя ступень Stress — 60,03 запроса/с. На пике Spike — 80,04 запроса/с. Служебные обращения исключены.')

fig,a=frame('Время ответа по сценариям Load','Перцентили одного HTTP-запроса, мс   •   6504 запроса за 5 минут')
fig.subplots_adjust(left=.19)
labels={'account':'Вход и профиль','history':'История заказов','browse':'Просмотр','search':'Поиск','editCart':'Корзина','checkout':'Заказ','readReviews':'Чтение отзывов','writeReview':'Запись отзыва'}
stats=sorted([(*np.percentile([r[2] for r in runs['load'] if r[4]==k],[95,99]),v) for k,v in labels.items()])
for i,(p,q,v) in enumerate(stats):
    a.plot([p,q],[i,i],lw=3,color='#9cb6c7')
    a.scatter([p,q],[i,i],color=[teal,blue],s=74)
    a.text(p-1.2,i,f'{p:.1f}',ha='right',va='center',color=teal)
    a.text(q+1.2,i,f'{q:.1f}',va='center',color=blue)
a.set(yticks=range(8),yticklabels=[s[2] for s in stats],xlim=(0,65),ylim=(-.65,7.65))
a.grid(axis='x')
for c,l in [(teal,'p95'),(blue,'p99')]:a.scatter([],[],color=c,label=l)
a.legend(loc='lower right',frameon=False)
save(fig,'02-latency','Общие перцентили Load — 49,32 мс (p95) и 52,52 мс (p99). Для записи отзыва доступны только 130 наблюдений.')
fig,a=frame('Какие операции замедлялись в ходе Load','Медиана времени ответа за каждую минуту, мс')
for k,c in [('POST /auth/login',navy),('GET /users/me/orders',orange),('POST /orders',teal),('GET /users/me',blue)]:
    vals=[np.median([v for t,r,v,_,_ in runs['load'] if r==k and i<=t<i+60]) for i in range(0,300,60)]
    a.plot(range(1,6),vals,'o-',lw=2.5,c=c)
    a.text(5.12,vals[-1],k,color=c,va='center',weight='bold')
    for i,v in enumerate(vals):a.text(i+1,v+(-3.4 if (k=='POST /orders' and i>=2) or (k=='GET /users/me/orders' and i<2) else 1.9),f'{v:.1f}',ha='center',color=c)
a.set(xlim=(.7,6.8),ylim=(0,60),xticks=range(1,6),xticklabels=[f'{i}-я мин.' for i in range(1,6)])
a.grid(axis='y')
save(fig,'03-history','Медиана времени получения истории выросла в 2,29 раза. Для установления причины нужны данные о размере ответа и запросах к БД.')

fig,axs=frame('Запас относительно целей Load','Доля от порога SLO, %   •   Пунктиром отмечено 100% от целевого значения',1,2)
fig.subplots_adjust(left=.18,wspace=.58)
for a,side in zip(axs,['left','right']):
    if side=='left':
        groups=['Нагрузка'];values=[21.68/20*100];texts=['21,68 / 20 RPS'];title='Минимум пропускной способности'
    else:
        groups=['Ошибки','p99','p95'];values=[0,52.521/10,49.322/5];texts=['0 / 0,5%','52,52 / 1000 мс','49,32 / 500 мс'];title='Верхние границы'
    a.set_title(title,fontsize=12,pad=12,color=navy)
    a.axvline(100,c=orange,ls='--')
    for i,(g,v,t) in enumerate(zip(groups,values,texts)):
        a.barh(i,v,height=.23,color=teal)
        a.text(0,i+.23,t)
    a.set(yticks=range(len(groups)),yticklabels=groups,xlim=(0,125),ylim=(-.55 if side=='right' else -1.55,len(groups)-.35 if side=='right' else 1.65),xticks=[0,25,50,75,100,125])
    a.grid(axis='x')
save(fig,'04-slo','Слева результат должен быть не ниже 100%, справа — строго ниже. Все пороги соблюдены. RPS рассчитан по плановому окну 300 с.')

fig,a=frame('Ошибки HTTP 403 в двух запусках Load','Число ответов за запуск   •   Ошибки основного сценария отделены от служебных запросов')
fig.subplots_adjust(left=.21)
for i,n in enumerate(['load','load-initial']):
    x=codes[n]['measure','403']
    y=codes[n]['sync','403']
    a.barh(i,x,height=.38,color=orange)
    a.barh(i,y,left=x,height=.38,color=navy)
    if x:
        a.text(1,i,'2 сценарных',color='white',ha='center',va='center',weight='bold')
        a.text(3,i,'2 служебных',color='white',ha='center',va='center',weight='bold')
    else:a.text(.05,i,'0 ошибок из 6504 измеряемых запросов',color=teal,weight='bold',va='center')
a.set(yticks=[0,1],yticklabels=['После обновления JWT','Первый запуск'],xticks=range(5),xlim=(0,4.25),ylim=(-.55,1.55))
a.grid(axis='x')
a.text(0,1.31,'Доля ошибок в сценариях — 2 из 6497 (0,0308%)')
save(fig,'05-errors','Первый запуск завершился с кодом 107. После повторного входа через 240 с все проверки прошли, код выхода — 0.')

shots=base/'screenshots'
shots.mkdir(exist_ok=True)
chrome=Path(os.environ['ProgramFiles'])/'Google/Chrome/Application/chrome.exe'
for n in names:
    raw=(base/n/'k6.log').read_text(encoding='utf8')
    lines=raw.splitlines()
    def excerpt(a,b):
        return raw[raw.index(a):raw.index(b,raw.index(a))].strip('\n')
    if n=='smoke':
        body=excerpt('  █ TOTAL RESULTS','    CUSTOM')
    elif n=='load-initial':
        body='\n\n'.join(x.split('\\n')[0] for x in lines if 'level=error' in x)
        body+='\n\n'+excerpt('  █ TOTAL RESULTS','    ✓ ')
    else:
        body=excerpt('  █ TOTAL RESULTS','    ✓ ')+'\n'
        body+='\n'.join(x for x in lines if x.strip().startswith(('shop_errors.','shop_requests.','shop_ms.','http_req_failed.','dropped_iterations.','iterations.')))
        body+='\n\n'+excerpt('    shop_ms.', '    shop_requests.')
    page=shots/(n+'.html')
    page.write_text(f"""<!doctype html><meta charset=utf-8><title>CarpetShop · {n}</title>
<style>body{{background:#101e2d;color:#ebf4ff;margin:48px;font:24px Segoe UI}}header{{color:#68d4c1}}h1{{font-size:38px;margin:14px 0}}pre{{border-left:4px solid #68d4c1;background:#152a3e;font:21px/1.38 Consolas,monospace;padding:28px 12px;white-space:pre-wrap}}a{{color:#b3c5db}}</style>
<header>CARPETSHOP &nbsp; / &nbsp; ДЗ10 &nbsp; / &nbsp; ЛОКАЛЬНЫЙ СТЕНД</header>
<h1>{n.upper()} &nbsp; · &nbsp; Фрагменты журнала k6</h1>
<a href="../{n}/k6.log">results/{n}/k6.log</a> &nbsp; · &nbsp; Код выхода {(base/n/'exit.txt').read_text()}
<pre>{html.escape(body)}</pre>""",encoding='utf8')
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        subprocess.run([str(chrome),'--headless','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND','--user-data-dir='+profile,'--window-size=1660,1060','--screenshot='+str(shots/(n+'.png')),page.as_uri()],check=True,timeout=35,stderr=subprocess.DEVNULL)
