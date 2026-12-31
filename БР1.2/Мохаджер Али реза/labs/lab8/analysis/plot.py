from pathlib import Path
import numpy as np, matplotlib.pyplot as plt,json,csv
from datetime import datetime,timezone
p=Path(__file__).resolve().parent
root=p.parent
data=[json.loads((root/x).read_bytes())['metrics'] for x in ('results/fixed-baseline.json','tuning/baseline.json','cycle/baseline.json')]
labels=['Исходный стенд','После настройки','После настройки + HPA']
colors=['#68798f','#2563ba','#008675']
keys=['avg','med','p(95)','p(99)','max']
with (p/'comparison.csv').open('w',encoding='utf-8-sig',newline='') as f:
 w=csv.writer(f);w.writerow(['stage','requests','RPS','error_rate','dropped',*keys])
 for l,d in zip(labels,data):
  row=[l,d['lab8_hits']['count'],d['lab8_hits']['rate'],d['lab8_errors']['value'],d['dropped_iterations']['count'],*[d['lab8_latency'][k] for k in keys]]
  w.writerow(row)
plt.rcParams.update({'font.family':'DejaVu Sans','font.size':11,'axes.spines.top':False,'axes.spines.right':False,'axes.spines.left':False,'axes.spines.bottom':False,'text.color':'#142e44','ytick.color':'#435970','xtick.color':'#435970','svg.fonttype':'none'})
def save(name):
 for ext in ['png','svg']:fig.savefig(p/(name+'.'+ext),dpi=190)
def heading(a,b):
 fig.text(.06,.925,a,fontsize=22,weight='bold');fig.text(.06,.868,b,fontsize=12,color='#42576c')
fig,axs=plt.subplots(2,3,figsize=(14,8))
fig.subplots_adjust(top=.735,left=.06,right=.97,bottom=.105,hspace=.52,wspace=.27)
heading('Время ответа API на трёх этапах','400 запросов на этап  /  3,33–3,34 запроса в секунду  /  0 ошибок и пропусков')
for i,(l,c) in enumerate(zip(labels,colors)):fig.text(.06+i*.305,.805,'●  '+l,color=c,weight='bold')
for ax,k,title in zip(axs.flat,[*keys,'rate'],['Среднее, мс','Медиана, мс','P95, мс','P99, мс','Максимум, мс','Запросы в секунду']):
 vals=[d['lab8_latency'][k] if k!='rate' else d['lab8_hits']['rate'] for d in data]
 ax.set_title(title,loc='left',weight='bold');ax.barh([2,1,0],vals,color=colors,height=.57);ax.set(xticks=[],yticks=[],xlim=(0,max(vals)*1.35))
 for y,v in zip([2,1,0],vals):ax.text(v+max(vals)*.03,y,format(v,'.3f' if k=='rate' else '.2f').replace('.',','),va='center',weight='bold')
fig.text(.06,.042,'Источник: k6 · lab8_latency и lab8_hits. Шкала каждого показателя начинается с нуля.',color='#516777')
save('latency')
t,cur,want,cpu,ready=np.loadtxt(root/'cycle/cycle.tsv').T
fig,(a,b)=plt.subplots(2,1,figsize=(14,8),sharex=True)
fig.subplots_adjust(top=.76,left=.09,right=.96,bottom=.15,hspace=.35)
heading('Catalog  /  Автоматическое масштабирование','31 декабря 2026 г.   •   UTC   •   Источник данных — опрос Kubernetes каждые 8–10 секунд')
for ax in [a,b]:
 ax.grid(axis='y',alpha=.22);ax.set_axisbelow(True)
 for i,(l,r) in enumerate([('smoke.start','pulse.end'),('baseline.start','baseline.end')]):
  u,v=[int((root/'cycle'/x).read_text()) for x in (l,r)]
  ax.axvspan(u,v,color=colors[i+1],alpha=.085)
  if ax==a:ax.text((u+v)/2,1.13,['Разгон · 1 200 запросов','Baseline · 400 запросов'][i],transform=ax.get_xaxis_transform(),ha='center',color=colors[i+1],weight='bold')
a.plot(t,cpu,color=colors[1],lw=2.6);a.axhline(55,color='#bf551d',ls='--');a.text(t[-1]-5,60,'Цель 55%',ha='right',color='#bf551d')
a.set(ylabel='CPU, % от запроса',ylim=(0,145))
b.step(t,want,where='post',color='#bf551d',lw=2.4,ls='--',label='Запрошено HPA')
b.step(t,ready,where='post',color=colors[2],lw=3,label='Готово',alpha=.85)
b.set(ylabel='Реплики',yticks=[1,2],ylim=(.77,2.3),xlim=(t[0],t[-1]))
ticks=np.arange(np.ceil(t[0]/60)*60,t[-1],60)
b.set_xticks(ticks,[datetime.fromtimestamp(x,timezone.utc).strftime('%H:%M') for x in ticks]);b.legend(loc='lower center',ncol=2,frameon=False,bbox_to_anchor=(.5,.24))
fig.text(.09,.045,'15:47:06 — готовы две реплики. В 15:52:56 после стабилизации снова готова одна реплика.',color='#42576c')
save('cycle')

sets=[*json.loads((root/'tuning/metrics.json').read_bytes()).values()][:2]+[json.loads((p/'resources.json').read_bytes())]
fig,axs=plt.subplots(1,3,figsize=(14,6))
fig.subplots_adjust(top=.71,left=.13,right=.96,bottom=.18,wspace=.38)
heading('Catalog  /  Нагрузка на реплики','Одинаковое окно 110 секунд в конце каждого Baseline. Данные Prometheus по каждому поду.')
rows=[v for s in sets for k,v in s.items() if k.startswith('catalog-')]
for j,(ax,title) in enumerate(zip(axs,['Средний CPU, m','Пик памяти, MiB','Ограничение CPU, %'])):
 ax.set_title(title,loc='left',weight='bold')
 vals=[r[j] for r in rows]
 ax.barh([3,2,1,0],vals,color=colors+['#54b9a7'],height=.55)
 ax.set(xticks=[],yticks=[],xlim=(0,max(vals)*1.38))
 if j==0:ax.set_yticks([3,2,1,0],['Исходный','Настройка','HPA · grrj9','HPA · 5psfk'])
 for y,v in zip([3,2,1,0],vals):ax.text(v+max(vals)*.03,y,f'{v:.2f}'.replace('.',','),va='center')
fig.text(.06,.07,'Ограничение CPU — доля периодов CFS с throttling. Пики памяти разных подов могут не совпадать по времени.',color='#42576c')
save('resources')


