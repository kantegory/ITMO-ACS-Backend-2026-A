# ДЗ8. Непрерывная интеграция и доставка CarpetShop

**Мохаджер Али реза · БР1.2**

[Отчёт в PDF](ДЗ8_Мохаджер%20Али%20реза_БР1.2.pdf) · [Редактируемый отчёт в Word](ДЗ8_Мохаджер%20Али%20реза_БР1.2.docx)

[Задание](https://github.com/kantegory/ITMO-ACS-Backend-2026-A/blob/19aba89277f8af545d98a28921a2384fdb4518de/README.md#дз8-настройка-cicd-для-облачной-инфраструктуры) · [Запуски GitHub Actions](https://github.com/alirzw-mhjr/ITMO-ACS-Backend-2026-A/actions?query=branch%3Ahw8) · [Манифесты K3s](k8s/manifests/)

Ветка `hw8` содержит пять сервисов Node.js и шлюз NGINX. При изменении кода GitHub Actions выбирает затронутые компоненты, проверяет их в изоляции и публикует образы в GitHub Container Registry (GHCR). Доставка на виртуальную машину Yandex Cloud выполняется по одному компоненту. В K3s версия каждого приложения закреплена по полному SHA-256 манифеста образа.

## Архитектура CarpetShop в нотации C4 Container

### 01. Система доставки

![Сборка, публикация в GHCR и доставка в K3s](docs/plantuml/ci-cd.svg)

[Открыть SVG](docs/plantuml/ci-cd.svg) · [Исходный код PlantUML](docs/plantuml/ci-cd.puml)

При ошибке тестов CI останавливается до публикации образов. Если проверка новой версии завершается ошибкой во время развёртывания, сценарий CD запускает откат к сохранённой ревизии.

### 02. Микросервисы магазина

![Маршрутизация запросов, хранение данных и доставка событий](docs/plantuml/runtime.svg)

[Открыть SVG](docs/plantuml/runtime.svg) · [Исходный код PlantUML](docs/plantuml/runtime.puml)

Шлюз направляет HTTP-запросы к пяти сервисам. У каждого сервиса своя база в общем экземпляре PostgreSQL. Сервис заказов публикует событие `order.created` в RabbitMQ, а сервис корзины получает его из очереди `cart.order-events`. Внутренние REST-вызовы указаны под схемой.

### Как обновить схемы

Откройте нужный файл `.puml` в [редакторе PlantUML](https://www.plantuml.com/plantuml/uml/), нажмите **Submit** и сохраните **SVG** рядом с исходником под тем же базовым именем. Для локальной генерации из каталога ДЗ8 используйте PlantUML со стандартной библиотекой C4.

```bash
plantuml -charset UTF-8 -tsvg docs/plantuml/ci-cd.puml docs/plantuml/runtime.puml
```

<details>
<summary>Предыдущие иллюстрации для отчёта</summary>

[CI/CD в PNG](docs/ci-cd-c4.png) · [Приложение в PNG](docs/runtime-c4.png) · [Генератор иллюстраций](docs/c4.mjs)

Для обновления этих иллюстраций выполните в каталоге `docs` команды `npm install --no-save @resvg/resvg-js@2.6.2` и `node c4.mjs`. Файлы в `docs/plantuml` при этом не меняются.

</details>

[Дополнительная схема процесса выпуска](docs/ci-cd.svg)

[Исходник Graphviz DOT](docs/ci-cd.dot) · [PNG для отчёта](docs/ci-cd.png). Для повторной отрисовки из каталога ДЗ8 выполните `dot -Tsvg docs/ci-cd.dot -o docs/ci-cd.svg`.

## Что запускает сборку

[Основной workflow](../../../../.github/workflows/hw8-catalog.yml) работает в форке `alirzw-mhjr/ITMO-ACS-Backend-2026-A` при push в `hw8` с изменением этого workflow или файлов в `app/`. [Алгоритм выбора](app/ci/changes.mjs) сравнивает состояние до push с HEAD. Переименование учитывается как удаление и добавление.

| Изменение относительно app/ | Сборка и проверки | Автоматическая доставка |
|---|---|---|
| `services/<имя>/` | Изменённые сервисы | Эти же сервисы |
| `services/shared/`, `package.json`, `package-lock.json`, `tsconfig.json`, `docker/Dockerfile.service` | Пять сервисов | Пять сервисов |
| `docker/nginx/`, `docker/Dockerfile.gateway` | Только шлюз | Шлюз после сверки ConfigMap |
| `.dockerignore`, `compose.build.yaml` | Все шесть | Все шесть |
| Только `ci/` | Все шесть с публикацией | Нет |
| Только основной workflow, без изменений приложения | Все шесть без публикации | Нет |
| Только README, схема или манифесты | Основной workflow не запускается | Нет |

При одновременном изменении тестов и кода проверяются все образы, а в CD попадают только затронутые компоненты. При первом push без базового SHA выполняется полная сборка без автоматической замены работающих версий.

## Локальная проверка

Нужны Git, Docker с Compose v2 и Node.js 22. Команды запускаются из каталога ДЗ8 в Bash. Compose описывает сборку образов. Для тестов не нужны пароли рабочего магазина.

```bash
cd app
docker compose -f compose.build.yaml config -q
TAG=hw8 docker compose -f compose.build.yaml build
node ci/changes.mjs "$(git rev-parse HEAD~1)"
for s in identity-service catalog-service cart-service order-service review-service; do
  node ci/test.mjs "carpetshop/$s:hw8" "$s" || exit 1
done
docker run --rm --network none \
  --add-host={identity,catalog,cart,order,review}-service:127.0.0.1 \
  carpetshop/api-gateway:hw8 nginx -t
```

[Dockerfile сервиса](app/docker/Dockerfile.service) использует Node.js 22 Alpine, `npm ci` и аргумент `SERVICE`. В итоговый образ входят общий код и один сервис. Процесс работает от пользователя `node`. Для запуска TypeScript нужен `tsx`, поэтому устанавливаются и devDependencies. [Образ шлюза](app/docker/Dockerfile.gateway) основан на NGINX Alpine.

[Тестовый сценарий](app/ci/test.mjs) создаёт изолированную сеть и временную PostgreSQL 16 для каждого сервиса. Проверяются запуск без root, идентификатор сервиса, ответ `/health` и HTTP 404. Для каталога дополнительно выполняются пять модульных тестов и запрос к пустой базе. Команда `nginx -t` проверяет конфигурацию шлюза. Эти тесты не воспроизводят полный цикл заказа с RabbitMQ.

## Доставка в облако

1. После успешных проверок раннер публикует `ghcr.io/alirzw-mhjr/carpetshop-<имя>:<Git SHA>`. Он получает digest из GHCR, скачивает образ по digest и сверяет локальный ID. Если список образов пуст, задание CD пропускается.
2. [Workflow доставки](../../../../.github/workflows/hw8-cd.yml) обрабатывает список последовательно. [Экспортёр](cd/export.py) проверяет SHA-256 манифеста, конфигурации и слоёв на раннере и формирует OCI-архив. Архив передаётся по SSH и импортируется в пространство `k8s.io` containerd. Этот путь позволяет работать при сбоях прямого подключения ВМ к GHCR.
3. [Скрипт деплоя](cd/catalog.sh) сверяет образы, параметры RollingUpdate и готовность приложения. Он сохраняет предыдущую ревизию, проверяет изменение через серверный dry-run и меняет образ выбранного Deployment. При совпадении digest повторная замена не требуется.
4. K3s создаёт дополнительный Pod при `maxSurge: 1` и сохраняет старую готовую реплику при `maxUnavailable: 0`. Для шлюза скрипт временно удерживает обе реплики и переключает Service на готовый Pod. После проверки восстанавливает селектор `app=api-gateway`. В штатном состоянии действуют `minReadySeconds: 10` и пауза `preStop` 15 секунд.
5. Скрипт проверяет `kubectl rollout status`, образ и ответ `GET /api/v1/carpets`. При ошибке после установки целевого образа обработчик завершения вызывает `kubectl rollout undo` для сохранённой ревизии и проверяет восстановление. Откат относится к шаблону Pod и не восстанавливает данные БД.

Для публикации нужен `GITHUB_TOKEN` с правом `packages: write`, для доставки достаточно чтения пакетов. В GitHub Actions Secrets задаются `SSH_HOST`, `SSH_USER`, `SSH_PRIVATE_KEY`. Ключ узла закреплён в workflow. Используются SSH на порту 2222 и существующий TLS-туннель на 443. На ВМ нужны Bash, Python 3, curl, flock и доступ к K3s через sudo без интерактивного запроса.

**Отдельные триггеры.** Изменение [release.json](cd/release.json) запускает [доставку выбранных digest](../../../../.github/workflows/hw8-release.yml). Это перечень отдельного выпуска, а не инвентаризация кластера. Изменение `cd/catalog.digest` запускает учебный сценарий каталога с откатом и повторной доставкой, если образ отличается. Обновлять эти файлы для правки документации не требуется.

## Состояние K3s и проверка расхождений

[Пять файлов YAML](k8s/manifests/) описывают 32 объекта в `carpetshop`. В [03-app.yaml](k8s/manifests/03-app.yaml) зафиксированы проверенные на стенде версии. Следующий деплой меняет кластер без автоматической записи нового digest в Git. Перед повторным применением снимка нужно сверить версии.

| Deployment | Порт Service | Начало digest |
|---|---:|---|
| identity-service | 3001 | `759f11f412ee` |
| catalog-service | 3002 | `ed0a80fd996f` |
| cart-service | 3003 | `aae96864c373` |
| order-service | 3004 | `78ffbbb1e6db` |
| review-service | 3005 | `6c86e8ea88e0` |
| api-gateway | 80 | `ad474f9a6d8e` |

Внешний запрос проходит через NGINX на ВМ, Traefik и Service `api-gateway`. PostgreSQL и RabbitMQ остаются StatefulSet с локальными образами ЛР7 и PVC. Для нового узла их образы нужно подготовить отдельно. Очередь `cart.order-events` получает событие `order.created` из обменника `carpetshop.events`.

Манифесты рассчитаны на существующий namespace, класс хранилища `local-path`, Traefik, Secret `db-auth`, `broker-auth` и `<имя-сервиса>-auth` для пяти сервисов. Внешние ConfigMap `gateway-config` и `schema-config` перекрывают файлы в образах. Перед заменой шлюза содержимое `default.conf` должно совпасть с файлом в Git. Для TypeORM проверяется `synchronize: false`. Значения секретов в репозиторий не входят.

Проверка из каталога ДЗ8 на узле с доступом к кластеру не меняет ресурсы. Для `kubectl diff` код 1 означает наличие отличий, код выше 1 означает ошибку.

```bash
sudo kubectl -n carpetshop get deploy,sts,pods,pvc
sudo kubectl -n carpetshop get deploy -o custom-columns='NAME:.metadata.name,READY:.status.readyReplicas,IMAGE:.spec.template.spec.containers[0].image'
sudo kubectl -n carpetshop diff -f k8s/manifests/
curl -fsS http://127.0.0.1/api/v1/carpets
```

## Результаты экспериментов

| Проверка | Результат |
|---|---|
| [Публикация шести образов](https://github.com/alirzw-mhjr/ITMO-ACS-Backend-2026-A/actions/runs/52354550505) | GHCR подтвердил шесть digest. В этом запуске CD пропущен. |
| [Обновление каталога](https://github.com/alirzw-mhjr/ITMO-ACS-Backend-2026-A/actions/runs/52352019366) | Ревизии 6 → 7 → 8 → 9. Все 65 контрольных запросов вернули HTTP 200. |
| [Изменение только identity-service](https://github.com/alirzw-mhjr/ITMO-ACS-Backend-2026-A/actions/runs/52363979519) | Изменён один файл. Собран и доставлен один сервис, ревизия 5 → 6. Получено 24 ответа HTTP 200. |
| [Отрицательный тест CI](https://github.com/alirzw-mhjr/ITMO-ACS-Backend-2026-A/actions/runs/52403094416) | Реальный ответ 200 сравнивался с ожидаемым 503. Проверка завершилась ошибкой. Для опыта были также отключены публикация и доставка. |
| [Проверка после исправления условий](https://github.com/alirzw-mhjr/ITMO-ACS-Backend-2026-A/actions/runs/52404009272) | Шесть образов прошли проверки. Изменился только workflow, публикация и доставка пропущены. |

При первоначальном переносе четырёх компонентов из-за тайм-аутов SSH использовался запуск скрипта с Windows через SSH. При первой замене шлюза монитор зафиксировал три ответа 502 и два запроса без ответа. После изменения порядка переключения трафика все 84 контрольных запроса вернули 200.

[Испытание отката](cd/rollback-test.sh) выполнялось в отдельном namespace с политикой deny-all. Контейнер запускал `sleep`, а readiness проверяла наличие файла сервиса идентификации. В образе корзины этого файла нет. После тайм-аута обработчик вернул исходный шаблон в ревизии 3. Сохранились UID, готовность и счётчики перезапусков восьми рабочих Pod. Получен 41 ответ HTTP 200, временный namespace удалён. Для повторения на подготовленной ВМ выполните `bash cd/rollback-test.sh` из каталога ДЗ8. Тест создаёт временные ресурсы и требует наличия обоих образов на узле.
