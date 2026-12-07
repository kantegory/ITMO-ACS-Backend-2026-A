# ЛР8. Нагрузка и масштабирование справочника

Два запуска k6 по 75 секунд и 60 запросов в секунду. Тест обращается к API ЛР7 через SSH-туннель на 127.0.0.1:18087. Маршрут GET /reference/api/industries/ читает справочник, данные не меняются.

- reference-load.js — сценарий и пороги.
- metrics-server.yaml — Metrics Server 0.7.2 для учебного K3s. Флаг kubelet-insecure-tls используется только на этом стенде с самоподписанным сертификатом kubelet.
- reference-resources.yaml — стратегический patch для Deployment reference-service.
- hpa.yaml — CPU 35 % от requests, от 1 до 2 pod, стабилизация уменьшения 45 секунд.
- before.json и after.json — результаты каждого запуска.
- before-pods.txt и after-pods.txt — измерения Kubernetes.
- grafana-dashboard.json — графики ресурсов, задержки, RPS, ошибок и числа реплик.

В Grafana откройте http://127.0.0.1:3030/d/lab8-load/ через SSH-туннель из ЛР6. Дашборд открывается в интервале эксперимента. Записи Loki хранятся три дня.

Запуск k6 из каталога работы:

~~~powershell
k6 run -e RATE=60 --out json=before-raw.jsonl --summary-export before.json reference-load.js
~~~

Для повторного прогона после применения настроек замените before в именах выходных файлов на after. Снимки pod и HPA собирает sample.sh через kubectl на ВМ. prepare-grafana.py переводит сырые измерения в пятисекундные интервалы, а publish-grafana.py загружает их в Loki и создаёт дашборд на ВМ.
