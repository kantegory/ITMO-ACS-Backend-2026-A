// Run from this directory: npm install --no-save @resvg/resvg-js@2.6.2 && node c4.mjs
import fs from 'node:fs'
import {Resvg} from '@resvg/resvg-js'
let a, bg='#f7f9fc', ink='#122e4b', gray='#52677c', blue='#105b9c', aqua='#006d69'
function t(x,y,s,size=18,c=ink,b=400,anchor='middle'){
a+='<text x="'+x+'" y="'+y+'" font-size="'+size+'" fill="'+c+'" font-weight="'+b+'" text-anchor="'+anchor+'">'+s+'</text>'}
function box(x,y,w,h,fill,stroke='none',r=14,dash=''){
a+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="2" stroke-dasharray="'+dash+'"/>'}
function start(i,title,desc,h){
a='<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="'+h+'" viewBox="0 0 1920 '+h+'" font-family="Arial, sans-serif"><defs><marker id="arrow" markerWidth="10" markerHeight="10" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L9 4L0 8Z" fill="#435e76"/></marker></defs>'
box(0,0,1920,h,bg,'none',0)
t(48,46,'CARPETSHOP     /     ДЗ 8                                     C4     •     УРОВЕНЬ 2     /     КОНТЕЙНЕРЫ',18,blue,700,'start')
t(1870,46,'0'+i+'   /   02',19,gray,700,'end')
t(48,104,title,44,ink,700,'start');t(48,143,desc,22,gray,400,'start')
}
function area(d,label,x,y){
a+='<path d="'+d+'" stroke="#6492b5" stroke-dasharray="10 7" fill="#eaf3fb" stroke-width="2"/>'
t(x,y,label,18,blue,700,'start')}
function card(x,y,title,tech,l1,l2,kind='c',w=336,h=172){
let ext=kind==='e',person=kind==='p',c=person?'#122e4b':ext?'#50647a':kind==='d'?aqua:blue
box(x-w/2,y-h/2,w,h,c)
if(person){a+='<circle cx="'+x+'" cy="'+(y-h/2-18)+'" r="31" fill="'+c+'" stroke="'+bg+'" stroke-width="5"/>'}
t(x,y-48,person?'ЧЕЛОВЕК':ext?'ВНЕШНЯЯ СИСТЕМА':'КОНТЕЙНЕР',14,'#deefff',700)
t(x,y-14,title,25,'white',700);t(x,y+13,tech,17,'#e1f3ff')
t(x,y+43,l1,18,'white');t(x,y+66,l2,18,'white')}
function edge(d){a+='<path d="'+d+'" fill="none" stroke="#435e76" stroke-width="2.4" stroke-linejoin="round" marker-end="url(#arrow)"/>'}
function label(x,y,l,p){t(x,y,l,17,ink,700);t(x,y+37,p,16,gray)}
function note(x,y,title,lines){
t(x,y,title,19,aqua,700,'start');lines.forEach((s,i)=>t(x,y+33+i*25,s,18,gray,400,'start'))}
function save(name,h){
let y=h-51
box(45,y-34,1830,2,'#d7e1eb','none',0)
for(let [x,c,s] of [[48,ink,'Человек'],[250,'#50647a','Внешняя система'],[555,blue,'Контейнер приложения'],[920,aqua,'Данные и сообщения']]){
box(x,y-11,19,19,c,'none',4);t(x+31,y+5,s,18,gray,400,'start')}
edge('M1310 '+y+'h62');t(1387,y+5,'Направление вызова или передачи данных',18,gray,400,'start')
a+='</svg>';fs.writeFileSync(name+'.svg',a)
for(let width of [960,3840])fs.writeFileSync(name+(width===960?'-small':'')+'.png',new Resvg(a,{fitTo:{mode:'width',value:width}}).render().asPng())}
start(1,'CI/CD  •  От коммита до обновления в K3s','Граница системы охватывает исполняемые задания GitHub Actions и сценарий доставки на виртуальной машине Yandex Cloud.',1170)
area('M980 184 H1410 V818 H503 V490 H980 Z','Система доставки CarpetShop',1000,215)
card(210,330,'Разработчик','Git','Меняет код и отправляет','коммит в ветку hw8.','p')
card(710,330,'Репозиторий','GitHub','Хранит код, Dockerfile','и описания workflow.','e')
card(1195,330,'Сборка и тесты','GitHub Actions · Node.js · Docker','Выбирает сервисы по git diff,','проверяет образы и API.')
card(1705,330,'Реестр образов','GitHub Container Registry','Хранит образы с тегом SHA','и манифесты по digest.','e')
card(1195,648,'Подготовка выпуска','GitHub Actions · Python','Проверяет SHA-256 слоёв','и собирает архив OCI.')
card(710,648,'Сценарий доставки','Bash · kubectl · k3s ctr','Обновляет по одному сервису.','При сбое запускает откат.')
card(210,648,'Kubernetes API','K3s · Yandex Cloud','Управляет Deployment,','ReplicaSet и готовностью Pod.','e')
card(710,932,'API магазина','NGINX · Traefik · API Gateway','Возвращает каталог через','GET /api/v1/carpets.','e')
card(1195,932,'Среда контейнеров','containerd · K3s','Распаковывает образ в k8s.io','и хранит его на узле.','e')
for(let [x,y] of [[980,330],[1410,330],[503,648]])box(x-2,y-35,4,70,x===503||x===980?bg:'#eaf3fb','none',0)
edge('M378 330H540');label(459,316,'Отправляет код','Git push')
edge('M878 330H1025');label(950,316,'Запускает CI','push · hw8')
edge('M1363 330H1535');label(1449,316,'Публикует','HTTPS · OCI')
edge('M1195 416V560');t(1210,469,'Передаёт список',17,ink,700,'start');t(1210,493,'digest · JSON',16,gray,400,'start')
edge('M1363 600H1705V418');label(1525,586,'Получает образ','HTTPS · digest')
edge('M1027 648H880');label(953,634,'Передаёт OCI','SSH')
edge('M542 648H380');label(461,634,'Меняет версию','HTTPS · kubectl')
edge('M710 734V844');t(724,785,'Проверяет',17,ink,700,'start');t(724,807,'HTTP 200',16,gray,400,'start')
edge('M815 734V767H1195V844');t(978,759,'Импортирует архив',17,ink,700);t(978,788,'ctr · локальный сокет',16,gray)
note(1490,745,'Условия выпуска',['Ошибка тестов блокирует публикацию.','Без списка образов CD пропускается.','Токен GHCR остаётся на раннере.'])
note(1490,903,'Контроль обновления',['maxUnavailable = 0, maxSurge = 1.','Скрипт проверяет Ready и каталог.','При сбое после замены образа','возвращает сохранённую ревизию.'])
note(46,890,'Область схемы',['Клиентский маршрут и зависимости','сервисов показаны на листе 02.'])
save('ci-cd-c4',1170)

start(2,'CarpetShop  •  Контейнеры приложения в K3s','Запросы к API проходят через входной прокси и шлюз. Каждый микросервис работает со своей базой в PostgreSQL.',1360)
area('M970 184 H1885 V1230 H35 V480 H970Z','CarpetShop  /  namespace carpetshop',998,215)
card(210,330,'Покупатель','Браузер','Просматривает каталог','и оформляет заказ.','p')
card(690,330,'Входной прокси','NGINX на ВМ · Traefik','Передаёт запросы в кластер','по правилам Ingress.','e')
card(1170,330,'api-gateway','NGINX · 80','Направляет запросы','по пути ресурса.')
box(968,295,4,70,bg,'none',0);edge('M378 330H520');label(449,316,'Вызывает API','HTTP')
edge('M858 330H1000');label(929,316,'Проксирует','HTTP · /api/v1')
note(1390,275,'Внутренние REST-вызовы',['Корзина запрашивает каталог.','Заказы используют корзину и каталог.','Каталог и отзывы обмениваются данными.','Отзывы обращаются к заказам и identity.'])
label(755,525,'Передаёт запрос выбранному сервису','HTTP · JSON')
for(let [x,n,p,l,m] of [[220,'identity',1,'Управляет учётными','записями и входом.'],[590,'review',5,'Хранит отзывы','и оценки товаров.'],[960,'catalog',2,'Выдаёт сведения','о коврах и категориях.'],[1330,'order',4,'Оформляет заказы','и сообщает об их создании.'],[1700,'cart',3,'Хранит позиции корзины','и очищает её после заказа.']]){
card(x,680,n+'-service','Node.js · Express · 300'+p,l,m,'c',320)
edge('M1170 416V540H'+x+'V592')
edge('M'+(x>1200?x-115:x)+' 766V850H650V972')}
label(430,837,'Читают и записывают данные','SQL · TCP 5432')
card(650,1060,'PostgreSQL','StatefulSet · PVC','Хранит пять баз данных,','по одной для каждого сервиса.','d',424)
card(1515,1060,'RabbitMQ','StatefulSet · PVC','Доставляет события через обменник','carpetshop.events.','d',490)
box(1444,840,25,20,'#eaf3fb','none',0);edge('M1450 766V837Q1470 850 1450 863V972');edge('M1740 974V768')
label(1260,910,'Публикует order.created','AMQP')
label(1595,910,'Доставляет событие','AMQP · cart.order-events')
save('runtime-c4',1360)
