# ЛР7 · Наблюдаемость CarpetShop

Вместо постоянного туннеля к выключаемой ВМ ЛР6 используется один Pod в пространстве monitoring на узле K3s. Все четыре контейнера используют сетевое пространство Pod. Публичных Service и Ingress для мониторинга нет. Входящий трафик блокирует NetworkPolicy. При потере узла наблюдаемость также теряется.

- Alloy читает pods и pods/log только в carpetshop через RoleBinding. Метки namespace, pod и container позволяют найти журнал каждой реплики.
- Каждые 15 секунд Alloy проверяет HTTP 200 на /health пяти сервисов и отправляет probe_success и probe_duration_seconds в Prometheus. В образах облачной версии /metrics возвращает 404. Длительность синтетической проверки не является p95 запросов покупателей.
- Loki хранит журналы, Prometheus — метрики. Заданный срок хранения — сутки. Тома emptyDir временные, при удалении Pod данные теряются, размер каждого тома ограничен 1 ГиБ. Дашборд восстанавливается из ConfigMap.
- Общие лимиты контейнеров составляют 1200 МиБ. Для учебного стенда выбран один Pod, поэтому при обновлении мониторинга возможен перерыв в сборе.

## Установка на узле

Из каталога с файлами stack.json, deploy.sh и verify.sh выполните:

~~~bash
bash deploy.sh
# После изменения ConfigMap перезапустите только мониторинг
# sudo kubectl -n monitoring rollout restart deploy/lr7
bash verify.sh
~~~

Для доступа запустите на узле и оставьте открытым:

~~~bash
sudo kubectl -n monitoring port-forward deployment/lr7 13000:3000
~~~

В отдельном терминале на рабочем компьютере откройте туннель с теми же параметрами SSH, что для входа на узел:

~~~bash
ssh -N -p 2222 -L 127.0.0.1:13000:127.0.0.1:13000 ali-ubuntu@<IP>
~~~

[Панель Grafana](http://127.0.0.1:13000/d/lr7/carpetshop). Логин admin. Пароль создаётся при первом запуске. Для просмотра в закрытом терминале узла выполните команду ниже. Не включайте вывод в отчёт.

~~~bash
sudo kubectl -n monitoring get secret grafana -o jsonpath='{.data.password}' | base64 -d; echo
~~~

В Explore проверьте Prometheus по запросу `probe_success` и Loki по запросу `{namespace="carpetshop"}`. Для проверки конкретного запроса используйте `{namespace="carpetshop",container="api-gateway"} |= "lr7-monitor"`.

