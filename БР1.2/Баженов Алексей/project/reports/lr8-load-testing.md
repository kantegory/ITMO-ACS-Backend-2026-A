# Нагрузочное тестирование облачной инфраструктуры и автоскейлинг (ЛР8)

> Отчёт ЛР8 для микросервисного приложения **Restaurant Booking** (ITMO ACS Backend, 2026). Сценарии — Grafana k6 2.4.0 (project/load-tests/), стенд — k3d-кластер restaurant-booking.

## 1. Задача и конфигурация стенда

Провести нагрузочные испытания развёрнутого в кластере k3d приложения Restaurant Booking сценариями из ДЗ10, проанализировать графики загрузки ресурсов, время отклика и узкие места, настроить горизонтальное автомасштабирование подов (HPA) и подобрать requests/limits.

Стенд: k3d-кластер restaurant-booking на сервере 82.179.250.71 (ноды k3d-restaurant-booking-server-0 и -agent-0, хост 8 vCPU / 7.3 GiB RAM), namespace restaurant (5 Deployment), restaurant-data (4× PostgreSQL 16 StatefulSet по 2 реплики + RabbitMQ), monitoring (Prometheus, Grafana, Loki, Promtail, node-exporter, blackbox-exporter). Генератор нагрузки — k6 2.4.0 на ПК (k6.exe, Windows), вне ноды приложения; 50 RPS итераций в пике = ~41 RPS HTTP-запросов в среднем за профиль.

| Параметр | Исходное состояние (до ЛР8) | После ЛР8 |
|---|---|---|
| Реплики (replicas) | 1 (Deployment), HPA не применялся (манифест 03-app/hpa.yaml лежал вне kustomize) | HPA 1..3 по CPU 70%, behavior |
| resources: gateway, auth-user-service | requests 100m/128Mi, limits 1000m/512Mi | requests 100m/128Mi, limits 1000m/512Mi (без изменений) |
| resources: restaurant/reservation/review-service | requests 100m/192Mi, limits 1000m/768Mi | requests 100m/192Mi, limits 1000m/768Mi (без изменений) |
| БД (restaurant_db) | 1 ресторан (Doc Bistro), 1 стол, 1 блюдо, 1 отзыв | 100 ресторанов, 500 столов, 800 блюд, 100 отзывов (seed-restaurants.sh) |
| Мониторинг | Prometheus/Grafana/Loki, дашборд restaurant-monitoring (CPU/RAM/диск/сеть/health) | без изменений |
| Нагрузка (k6) | smoke 2 VU, load 50 RPS (~9 мин) | load 50 RPS на каждом этапе |

Исходные манифесты в репозитории: project/k8s/03-app/base-gateway.yaml (gateway), base-services.yaml (4 сервиса), HPA — project/k8s/03-app/hpa.yaml. В 03-app/hpa.yaml добавлен behavior, и он включён в базовый kustomization (project/k8s/03-app/kustomization.yaml: resources += hpa.yaml).

## 2. Базовый прогон до оптимизации

### 2.1. Стенд и методика

В момент выполнения ЛР8 кластер ресторана поднимался после перезагрузки хоста: kubeconfig указывал на 0.0.0.0:6445 (не работал kubectl), сервисы стартовали после долгого fsync томов PostgreSQL; после восстановления — 2 ноды Ready, все поды 1/1, pg_stat_replication streaming=1.

По методичке на штатных лимитах (1000m CPU на под) сервис 50 RPS держит свободно: HPA уже на 50 RPS поднимал сервисы до 2–3 реплик, то есть заметной деградации нет. Поэтому по рекомендации из 04-hpa-and-tuning.md нагрузка искусственно зажата: HPA удалены, 1 реплика, requests 50m/128Mi, limits 150m/256Mi (скрипт project/load-tests/scripts/lr8-mode.sh clamp).

```text
bash project/load-tests/scripts/seed-loadtest.sh      # loadtest@example.com / loadtest123
bash project/load-tests/scripts/seed-restaurants.sh   # 100 ресторанов, 500 столов, 800 блюд, 100 отзывов
bash project/load-tests/scripts/lr8-mode.sh clamp     # HPA удалены, 1 реплика, 50m/128Mi, 150m/256Mi
k6 run -e BASE_URL=http://82.179.250.71:82 -e PROFILE=load project/load-tests/load-test.js
```

Режим clamp применился ко всем пяти Deployment (рисунок 1): HPA удалены, у каждого сервиса по одной реплике, requests 50m CPU / 128Mi памяти, limits 150m CPU / 256Mi — то есть поду доступно 15% ядра вместо 100%. Образы при этом штатные (sha-879d817…), поэтому измеряется текущая сборка приложения в заведомо тесных рамках, а не отдельная «тестовая» версия.

![Рисунок 1](lr8-screenshots/01-clamp-mode.png)

*Рисунок 1. Применение режима clamp: HPA удалены, по одной реплике, requests 50m/128Mi и limits 150m/256Mi у всех пяти Deployment*

### 2.2. Результаты базового прогона

Прогон Load: ramping-arrival-rate 20 → 50 итераций/с, удержание 5 мин, спад (около 8 минут). Уже на 51-й секунде k6 вывел предупреждение WARN Insufficient VUs: reached 150 active VUs and cannot initialize more (рисунок 2) — генератор упёрся в предел maxVUs, потому что ответы шли секундами. Сводка прогона (лог k6):

```text
  █ TOTAL RESULTS
    checks_total.......: 32172      checks_succeeded...: 57.46%  18488 / 32172
    business_errors....................: 0.28%  7 out of 2475
    http_req_failed....................: 46.02%  7415 out of 16110
    http_reqs..........................: 16110  33.30/s
    http_req_duration..................: avg=2.27s  med=1.09s  max=10.72s  p(95)=6.75s  p(99)=7.81s
      { endpoint:list }................: p(95)=6.60s  p(99)=7.45s
      { endpoint:login }...............: p(95)=7.96s  p(99)=8.81s
      { endpoint:menu }................: p(95)=6.59s  p(99)=7.44s
      { endpoint:read }................: p(95)=6.62s  p(99)=7.78s
      { endpoint:reservation_write }...: p(95)=6.93s  p(99)=8.00s
      { endpoint:reviews }.............: p(95)=6.59s  p(99)=7.58s
    dropped_iterations.................: 3713  (7.7/s) — k6 не успевал выдать целевой RPS
    iterations.........................: 16086  33.25/s
```

![Рисунок 2](lr8-screenshots/02-base-run-warn.png)

*Рисунок 2. Начало базового прогона k6: WARN Insufficient VUs — генератору не хватало виртуальных пользователей из-за секундных задержек*

Нарушены все SLO, и k6 явно перечисляет проваленные пороги: http_req_failed и http_req_duration для всех шести групп эндпоинтов. p95 по группам 6.6–8.0 с при целевом < 300–600 мс, p99 7.4–8.8 с при < 800–1500 мс. 46% HTTP-запросов завершились ошибкой — это таймауты и 5xx от gateway (503 при ошибке проксирования, 502/504 от nginx). Вместо ~41 итерации/с в среднем по профилю получено 33.3, дропнуто 3713 итераций (18%), а число активных виртуальных пользователей упёрлось в 150.

Причина ожидаемая: 150m CPU на под — это 15% ядра на сервис, при 50 RPS включается CFS-throttling, и чем больше работы у сервиса, тем сильнее он тормозит: gateway обслуживает все запросы, auth-service считает bcrypt при логине, restaurant-service отдаёт 5 из 8 чтений.

## 3. Внесённые изменения

### 3.1. HPA (project/k8s/03-app/hpa.yaml, применён и в prod overlay)

Пять HorizontalPodAutoscaler (autoscaling/v2) на gateway, auth-user-service, restaurant-service, reservation-service, review-service: minReplicas 1, maxReplicas 3, метрика — CPU 70% от requests. Добавлен behavior: рост сразу (stabilizationWindowSeconds 0, политики +100%/30 с или +2 pod/30 с, selectPolicy Max), спад плавный (stabilizationWindowSeconds 180, −50%/60 с) — защита от флаппинга.

```text
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata: { name: gateway, namespace: restaurant }
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: gateway }
  minReplicas: 1
  maxReplicas: 3
  metrics:
    - type: Resource
      resource: { name: cpu, target: { type: Utilization, averageUtilization: 70 } }
  behavior:
    scaleUp:
      stabilizationWindowSeconds: 0
      selectPolicy: Max
      policies:
        - { type: Percent, value: 100, periodSeconds: 30 }
        - { type: Pods, value: 2, periodSeconds: 30 }
    scaleDown:
      stabilizationWindowSeconds: 180
      selectPolicy: Max
      policies:
        - { type: Percent, value: 50, periodSeconds: 60 }
```

Также в project/k8s/overlays/prod/kustomization.yaml добавлен resources: ../../03-app/hpa.yaml — теперь HPA применяется штатным деплоем (CI: kubectl apply -k k8s/overlays/prod).

Возврат стенда в рабочий режим (рисунок 3): сначала kubectl set resources вернул штатные requests/limits (100m CPU, память 128Mi и 192Mi в requests; 1000m CPU, 512Mi и 768Mi в limits) — все пять Deployment обновлены, — затем lr8-mode.sh hpa создал пять HorizontalPodAutoscaler с MINPODS 1 и MAXPODS 3.

![Рисунок 3](lr8-screenshots/03-restore-and-hpa.png)

*Рисунок 3. Возврат штатных requests/limits и применение пяти HPA (min 1, max 3, цель по CPU 70%)*

### 3.2. requests/limits

Подобраны по замерам kubectl top под нагрузкой 50 RPS (HPA до 3 реплик, см. п. 4): gateway 16–30 MiB / до 190m, auth-user-service 38–120 MiB / до 128m, restaurant-service 39–50 MiB / до 170m, reservation-service 41–49 MiB / до 80m, review-service 44 MiB / до 45m. Текущие requests/limits в репозитории этим замерам соответствуют и оставлены без изменения:

| Сервис | requests CPU | limits CPU | requests memory | limits memory |
|---|---|---|---|---|
| gateway | 100m | 1000m | 128Mi | 512Mi |
| auth-user-service | 100m | 1000m | 128Mi | 512Mi |
| restaurant-service | 100m | 1000m | 192Mi | 768Mi |
| reservation-service | 100m | 1000m | 192Mi | 768Mi |
| review-service | 100m | 1000m | 192Mi | 768Mi |

Запас по CPU 10× от requests (HPA целится в 70% от 100m = 70m, лимит 1000m не даёт throttling на пиках), память limits = 4× requests — OOMKill не наблюдались.

### 3.3. Прочее

- project/load-tests/scripts/seed-restaurants.sh — наполнение БД (100 ресторанов, 500 столов, 800 блюд, 100 отзывов), идемпотентно, только через API.
- project/load-tests/load-test-filter.js — сценарий только фильтров (city/district/cuisineType/priceCategory/sort) для проверки узких мест БД.
- project/load-tests/scripts/lr8-mode.sh — переключение режимов стенда: clamp / fixed / hpa / status / limits.
- Отладка доступа: INTERNAL_TOKEN в Secret app-secrets отличается от дефолта в коде («shared-internal-secret-token-change-me»); seed-restaurants.sh использует корректное значение и подсказывает при INVALID_INTERNAL_TOKEN. kubeconfig починен: https://127.0.0.1:6445.
## 4. Повторный прогон с HPA и тюнингом

Стенд возвращён в штатный режим (requests 100m, limits 1000m CPU, память 128/512Mi и 192/768Mi) и применены HPA из репозитория. Затем тот же профиль Load 50 RPS:

```text
bash project/load-tests/scripts/lr8-mode.sh hpa   # 03-app/hpa.yaml с behavior
k6 run -e BASE_URL=http://82.179.250.71:82 -e PROFILE=load project/load-tests/load-test.js
```

Повторный прогон стартовал штатно (рисунок 4): сценарий тот же — до 50 итераций/с, maxVUs 150, 4 стадии, — но предупреждения о нехватке виртуальных пользователей уже нет: задержки сократились до сотен миллисекунд, и генератору хватало VU на всём профиле.

![Рисунок 4](lr8-screenshots/04-hpa-run-start.png)

*Рисунок 4. Начало повторного прогона k6 с HPA: тот же профиль Load, предупреждений Insufficient VUs нет*

Итоговая сводка повторного прогона приведена на рисунке 5, ниже — те же значения текстом:

```text
  █ TOTAL RESULTS
    checks_total.......: 39598      checks_succeeded...: 100.00%  39598 / 39598
    business_errors....................: 0.00%  0 out of 2887
    http_req_failed....................: 0.00%  0 out of 19823
    http_reqs..........................: 19823  41.12/s
    http_req_duration..................: avg=26.19ms  med=13.79ms  max=783.4ms  p(95)=72.08ms  p(99)=304.89ms
      { endpoint:list }................: p(95)=31.34ms   p(99)=295.90ms
      { endpoint:login }...............: p(95)=106.47ms  p(99)=317.44ms
      { endpoint:menu }................: p(95)=27.94ms   p(99)=325.91ms
      { endpoint:read }................: p(95)=27.05ms   p(99)=228.45ms
      { endpoint:reservation_write }...: p(95)=143.28ms  p(99)=408.19ms
      { endpoint:reviews }.............: p(95)=24.06ms   p(99)=108.32ms
    iterations.........................: 19799  41.07/s
```

![Рисунок 5](lr8-screenshots/05-hpa-run-totals.png)

*Рисунок 5. Итоговая сводка повторного прогона: 0 ошибок, 100% проверок, p95 72 мс и p99 305 мс — все пороги SLO выполнены*

Все пороги SLO выполнены с большим запасом, и k6 не отметил ни одного проваленного порога: p95 чтения 24.1–31.3 мс при цели < 300 мс, p95 записи 143.3 мс при < 500 мс, p95 логина 106.5 мс при < 600 мс; p99 по группам 108–408 мс при допустимых 800–1500 мс. Доля ошибок упала с 46.02% до 0.00%, бизнес-ошибок нет, все 39 598 проверок пройдены (100% против 57.46% в базовом прогоне). Пропускная способность 41.12 HTTP-запроса/с и 41.07 итерации/с — это ровно средний темп профиля (20 → 50 → 20 → 0), то есть целевой RPS выдержан, а 19 799 итераций соответствуют расчётным ~19 800. Единичные выбросы до 783 мс на перцентили не влияют: p99 остаётся 305 мс.

### 4.1. Загрузка ресурсов узла по Grafana

Панели дашборда restaurant-monitoring, снятые во время прогонов, показывают метрики узла (job node-exporter), а не отдельных подов: задержки и ошибки измеряются k6, а по Grafana видно, насколько загружен хост и как меняется потребление ресурсов при масштабировании.

Базовый прогон на зажатых лимитах, интервал 00:50–01:05 (рисунки 6–7): память узла держится в диапазоне 2.92–3.28 ГиБ, загрузка CPU — 12–26%. То есть узел был загружен слабо, а сервисы всё равно отвечали секундами: узкое место сидело в limits.cpu 150m на под, а не в мощности хоста. Это же объясняет и низкое потребление памяти — при throttling поды успевают меньше работы и держат меньше данных.

![Рисунок 6](lr8-screenshots/06-ram-base-run.png)

*Рисунок 6. Grafana: память узла (RAM used, ГиБ) во время базового прогона, 00:54–01:01 — 2.92–3.28 ГиБ*

![Рисунок 7](lr8-screenshots/07-cpu-base-run.png)

*Рисунок 7. Grafana: загрузка CPU узла во время базового прогона, 00:50–01:05 — 12–26%*

Повторный прогон с HPA, интервал 01:20–01:36 (рисунки 8–9): память выросла примерно до 3.5–3.6 ГиБ, загрузка CPU — до 34%. Прирост закономерен: нагрузку обрабатывают уже до трёх реплик каждого сервиса, поэтому и CPU, и память узла выросли, хотя время ответа при этом сократилось в десятки раз. Запас у узла остаётся: 34% CPU и половина памяти из 7.3 ГиБ.

![Рисунок 8](lr8-screenshots/08-ram-hpa-run.png)

*Рисунок 8. Grafana: память узла во время повторного прогона с HPA, 01:24–01:36 — рост до ~3.6 ГиБ*

![Рисунок 9](lr8-screenshots/09-cpu-hpa-run.png)

*Рисунок 9. Grafana: загрузка CPU узла во время повторного прогона с HPA, 01:20–01:35 — до 34%*

После завершения прогона автоскейлеры вернули поды к minReplicas: kubectl -n restaurant get hpa показывает REPLICAS 1/3 у всех пяти HPA, то есть scale-down со stabilizationWindowSeconds 180 с отработал и кластер вернулся в исходное состояние.

Итоговое сравнение «до» и «после» (профиль Load 50 RPS; «до» — сводка базового прогона из лога k6, «после» — значения с рисунка 5):

| Показатель | До (clamp: 1 репл., 150m) | После (HPA 1..3, limits 1000m) | SLO (ДЗ10) | Вывод |
|---|---|---|---|---|
| http_req_failed | 46.02% | 0.00% | < 1% | выполнено |
| business_errors | 0.28% | 0.00% | < 1% | выполнено |
| RPS HTTP (итераций) | 33.3 (33.3) | 41.1 (41.1) | ~41 (средний темп профиля) | выполнено |
| p95 чтение (list/menu/read/reviews) | 6.59–6.62 с | 24.1–31.3 мс | < 300 мс | выполнено |
| p99 чтение | 7.44–7.78 с | 108–326 мс | < 800 мс | выполнено |
| p95 запись (reservation_write) | 6.93 с | 143.3 мс | < 500 мс | выполнено |
| p99 запись | 8.00 с | 408.2 мс | < 1200 мс | выполнено |
| p95 логин | 7.96 с | 106.5 мс | < 600 мс | выполнено |
| p99 логин | 8.81 с | 317.4 мс | < 1500 мс | выполнено |
| dropped_iterations | 3713 (18%) | нет (профиль выдержан) | — | RPS выдержан |
| Реплики в конце прогона | 1 (HPA нет) | 1 (вернулись к min после спада) | — | scale-down работает |

Узкие места: (1) базовый прогон — искусственно зажатый CPU (limits 150m на под, тяжелее всего gateway и restaurant-service), при этом CPU узла был загружен лишь на 12–26%, то есть ограничение сидело в лимитах подов; (2) после снятия лимитов и включения HPA запас ещё есть, но следующий предел — maxReplicas 3: при росте нагрузки дальше имеет смысл поднять его до 5–6 с учётом потолка PostgreSQL (по умолчанию max_connections=100, по 10 соединений на под) и памяти узла (3.6 из 7.3 ГиБ на трёх репликах).

## 5. Вывод

Проведены нагрузочные испытания k3d-стенда Restaurant Booking сценариями k6 из ДЗ10 (Load 50 RPS, 80% чтение / 20% запись+логин). На искусственно зажатых лимитах (1 реплика, 150m CPU) система деградирует: 46.02% ошибок, p95 6.6–8.0 с, 33.3 итерации/с вместо ~41 по профилю, 3713 дропнутых итераций, а k6 упирается в 150 активных VU и пишет Insufficient VUs; при этом CPU узла загружен лишь на 12–26% — значит, ограничение в лимитах подов, а не в железе. После возврата штатных лимитов (requests 100m / limits 1000m) и применения HPA (autoscaling/v2, CPU 70%, 1..3 реплики, behavior: быстрый scale-up, плавный scale-down 180 с) прогон прошёл без единой ошибки: 100% проверок, p95 72 мс и p99 305 мс по всем запросам, p95 чтения 24–31 мс, записи 143 мс, логина 107 мс — все SLO ДЗ10 выполнены с кратным запасом, 41.1 запроса/с соответствует профилю. По Grafana видно, что с HPA нагрузка на узел выросла до 34% CPU и ~3.6 ГиБ памяти, потому что запросы обрабатывают до трёх реплик, а после спада автоскейлеры вернули поды к одной реплике — scale-down настроен корректно.

