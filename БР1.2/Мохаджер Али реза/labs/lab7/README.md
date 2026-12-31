# ЛР7. Развёртывание CarpetShop в Yandex Cloud

На одной ВМ Ubuntu в зоне ru-central1-a работает K3s. Пять сервисов и шлюз имеют по одной реплике. PostgreSQL и RabbitMQ используют локальные тома. При потере ВМ потребуется восстановление из резервной копии.

## Путь запроса и события заказа

```mermaid
flowchart TB
  U[Клиент] -->|HTTP 80| N
  subgraph VM [Yandex Compute Cloud · Ubuntu]
    N[NGINX] -->|30080| T[Traefik]
    subgraph Shop [K3s · carpetshop]
      T -->|Ingress| G[API Gateway]
      G --> I[Identity]
      G --> C[Catalog]
      G --> A[Cart]
      G --> O[Order]
      G --> R[Review]
      I & C & A & O & R --> P[(PostgreSQL · 4 Gi)]
      O -->|order.created| Q[(RabbitMQ · 1 Gi)]
      Q -->|cart.order-events| A
    end
    subgraph Mon [monitoring]
      L[Alloy] --> M[Prometheus]
      L --> K[Loki]
      M & K --> F[Grafana]
    end
    L -. проверки /health и чтение логов .-> Shop
  end
```

## Развёртывание и проверка

Исходное условие миграции — работающие контейнеры Docker Compose на той же ВМ. В каталоге k3s находятся параметры узла и Traefik. В migration сохранены сценарии резервирования, импорта локальных образов в containerd, подготовки конфигурации, восстановления данных, сравнения и переключения трафика. Повторный запуск миграции на действующем стенде может изменить данные. Для проверки достаточно команд ниже.

| Манифест | Назначение |
|---|---|
| 00-policy.yaml | NetworkPolicy, запрет по умолчанию и разрешённые соединения |
| 01-services.yaml | Service и ConfigMap, внутренние адреса сервисов |
| 02-storage.yaml | StatefulSet и шаблоны PVC для БД и брокера |
| 03-app.yaml | Deployment, probes, requests и limits, ссылки на Secret |
| 04-ingress.yaml | Маршрут Traefik к шлюзу |

Дополнительные ConfigMap и Secret создаёт migration/stage.sh. Образы с тегом lab7 импортированы локально из Docker. Чистая сборка по Dockerfile в рамках этой проверки не выполнялась.

```bash
sudo kubectl get all -n carpetshop
sudo kubectl -n carpetshop get ingress,pvc,networkpolicy
sudo kubectl -n monitoring get pods
curl -i http://127.0.0.1/api/v1/carpets
```

## Результаты испытаний

- [Замена Pod каталога](tests/catalog-heal.log). Новый UID, Ready через 12 с при цели 120 с. Все выборочные запросы вернули HTTP 200.
- [Откат](tests/roll-verified.log). В ревизии 5 появился заголовок X-LR7-Version со значением canary. В ревизии 6 исходный шаблон восстановлен за 18 с при цели 5 мин. Заголовок исчез.
- [Заказ](tests/order-lr7-v2.log). Заказ № 1 на сумму 1250 сохранён в PostgreSQL. После события order.created корзина пользователя 6 пуста.
- [Мониторинг](monitoring/verified.txt). Пять успешных проверок доступности и восемь источников логов в Loki. Grafana доступна через SSH-туннель.
- [Восстановление](tests/pg-restore-verify.log). Два набора по пять баз проверены в отдельных тестовых БД. Ежедневно сохраняются [базы](backup/README.md) и [определения RabbitMQ](backup/RabbitMQ.md). Определения не содержат сообщения очередей.

## Ограничения стенда

В пределах бюджета используется один узел. Drain без второго узла не показал бы перенос нагрузки. Домен отсутствует, поэтому [внешняя проверка](tests/public-api.log) выполнена по IP через HTTP. Порт 443 занят SSH через stunnel. В отличие от ДЗ7, доступ к SSH не ограничен доверенным IP из-за смены адреса выхода Happ. Группа безопасности по умолчанию разрешает весь входящий трафик. На ВМ действуют UFW и дополнительные правила фильтрации K3s. Для постоянной эксплуатации следует выделить отдельную группу безопасности и стабильный адрес администрирования.
