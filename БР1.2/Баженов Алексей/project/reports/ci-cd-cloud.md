# CI/CD для облачной инфраструктуры (ДЗ8)

Автоматизированный пайплайн непрерывной интеграции и доставки микросервисного
приложения **Restaurant Booking** в целевой кластер Kubernetes на сервере
`82.179.250.71` (k3d).

---

## 1. Цель и результат

Задание ДЗ8: реализовать автоматизированный пайплайн CI/CD компонентов
микросервисного приложения в целевую облачную инфраструктуру.

Результат:

| Требование ДЗ8 | Как выполнено |
|---|---|
| CI: сборка и проверка | джоба `ci`: `docker compose config`, `tsc --noEmit` в 4 TS-сервисах, `node --check` для gateway, `kustomize`-валидация |
| Артефакт в registry | джоба `release`: 5 образов в GHCR с тегом `sha-<commit>` (immutable) |
| CD: доставка в кластер | джоба `deploy`: `kustomize edit set image` → `kubectl apply -k` → `rollout status` |
| Проверки после деплоя | джоба `verify`: `/health` снаружи + проверка тега в кластере + health сервисов изнутри |
| Откат при ошибке | `kubectl rollout undo` для всех уже обновлённых Deployment'ов |
| Триггер | `push` в `main` (+ `workflow_dispatch` для ручного прогона) |

Ключевое отличие от ДЗ6: ДЗ6 обновлял **Docker Compose** на сервере
(`git pull` + `docker compose up`). ДЗ8 обновляет **кластер Kubernetes**
через registry, kustomize и rollout — образ не собирается на сервере и не
пропадает при пересоздании подов.

---

## 2. Архитектура пайплайна

```
          push в main
              │
              ▼
┌─────────────────────────────────────────────────────────────┐
│ ci  (ubuntu-24.04)                                          │
│   • docker compose --env-file .env.ci config                │
│   • npm ci + tsc --noEmit × 4 TS-сервиса                    │
│   • node --check gateway/server.js                          │
│   • kubectl kustomize k8s/overlays/prod                     │
└───────────────────────────────┬─────────────────────────────┘
                                │ needs
                                ▼
┌─────────────────────────────────────────────────────────────┐
│ release  (matrix: gateway + 4 сервиса)                      │
│   • docker/build-push-action                                │
│   • теги sha-<commit> и latest                              │
│   • push в ghcr.io/nillkiga/restaurant-booking/<svc>        │
│   • кэш через type=gha                                      │
└───────────────────────────────┬─────────────────────────────┘
                                │ needs
                                ▼
┌─────────────────────────────────────────────────────────────┐
│ deploy  (SSH на сервер)                                     │
│   git fetch + git reset --hard origin/main                  │
│   kustomize edit set image …=…:sha-<commit>                 │
│   k3d image import (k3d не видит образы docker-демона)      │
│   kubectl apply -k k8s/overlays/prod                       │
│   kubectl rollout status deploy/<svc> (180 s)              │
│   ── при провале: kubectl rollout undo ──                   │
└───────────────────────────────┬─────────────────────────────┘
                                │ needs
                                ▼
┌─────────────────────────────────────────────────────────────┐
│ verify  (SSH на сервер)                                     │
│   curl http://127.0.0.1:8010/health                         │
│   тег в кластере == sha-<commit>                            │
│   wget /health у 4 сервисов изнутри кластера                │
└─────────────────────────────────────────────────────────────┘
```

---

## 3. Образы и registry

Образы собираются на раннере из тех же Dockerfile, что и Docker Compose,
и публикуются в **GitHub Container Registry**:

| Сервис | Образ | Dockerfile |
|---|---|---|
| gateway | `ghcr.io/nillkiga/restaurant-booking/gateway` | `project/gateway/Dockerfile` |
| auth-user-service | `ghcr.io/nillkiga/restaurant-booking/auth-user-service` | `project/services/auth-user-service/Dockerfile` |
| restaurant-service | `ghcr.io/nillkiga/restaurant-booking/restaurant-service` | `project/services/restaurant-service/Dockerfile` |
| reservation-service | `ghcr.io/nillkiga/restaurant-booking/reservation-service` | `project/services/reservation-service/Dockerfile` |
| review-service | `ghcr.io/nillkiga/restaurant-booking/review-service` | `project/services/review-service/Dockerfile` |

Теги:

- `sha-<первые 12 символов коммита>` — **immutable**, именно его деплоит CI.
  Такой тег не перезаписывается, значит откат `rollout undo` гарантированно
  вернёт тот образ, что был раньше;
- `latest` — для ручного `docker pull` и для первого ручного запуска.

Почему не собирать образы на сервере (как в ЛР7):

1. В облаке/кластере под может быть пересоздан на другом узле — образ из
   локального docker хоста ему не доступен;
2. артефакт, собранный на раннере и проверенный в `ci`, отличается от
   «того, что случайно собрало `docker compose up` на сервере»;
3. нет отката: `latest` перезаписан — вернуть предыдущую версию нельзя.

Права и доступ настраиваются один раз — см. [`.github/REGISTRY.md`](../.github/REGISTRY.md).

---

## 4. Kustomize: как устроены манифесты

ЛР7-манифесты остаются исходниками и продолжают работать вручную:

```
k8s/
├── 00-namespace.yaml … 07-backup.yaml     # ЛР7, `kubectl apply -f k8s/`
├── 03-app/                                # kustomize-база приложения
│   ├── kustomization.yaml                 # образы GHCR, IfNotPresent, ghcr-pull
│   ├── base-services.yaml                 # копия ЛР7 03-services.yaml
│   └── base-gateway.yaml                  # копия ЛР7 04-gateway.yaml
└── overlays/
    ├── prod/  kustomization.yaml          # деплой из CI (тег sha-<commit>)
    └── local/ kustomization.yaml          # ручной режим k3d (imagePullPolicy: Never)
```

База (`03-app/`) решает три вещи:

1. **имена образов** — через секцию `images:` заменяются на GHCR;
2. **политика загрузки** — `imagePullPolicy: Never` в ЛР7 был нужен из-за
   `k3d image import`; для registry нужен `IfNotPresent`;
3. **pull-secret** — `imagePullSecrets: [{ name: ghcr-pull }]` во всех
   Deployment'ах.

Overlay `prod` только меняет тег:

```bash
kustomize edit set image ghcr.io/nillkiga/restaurant-booking/gateway=…:sha-abc123
```

> Подводный камень. В kustomize стратегический merge не склеивает
> списки по name (в отличие от `kubectl patch`). Один общий patch на
> `target: {kind: Deployment}` подменил бы `containers` целиком и сломал
> `gateway` (в него попал бы контейнер `auth-user-service`). Поэтому в
> `03-app/kustomization.yaml` патчи заданы отдельно для каждого Deployment.
> Проверка: `kubectl kustomize k8s/overlays/prod | grep -c "kind: Deployment"`
> → `5`, и у каждого Deployment ровно один контейнер со своим именем.

---

## 5. Workflow `.github/workflows/deploy.yml`

```yaml
name: Deploy

on:
  push:
    branches: [main]
    paths-ignore: ['**/*.md', '**/*.pdf', '**/*.docx']
  workflow_dispatch:

env:
  IMAGE_PREFIX: ghcr.io/nillkiga/restaurant-booking
  NAMESPACE: restaurant
  REGISTRY: ghcr.io

jobs:
  ci:
    name: CI (lint + config)
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v4
      # … compose config, tsc × 4, node --check, kustomize build …

  release:
    name: Release images (GHCR)
    needs: ci
    permissions: { contents: read, packages: write }
    # matrix по 5 сервисам + docker/build-push-action

  deploy:
    name: Deploy to cluster
    needs: release
    # appleboy/ssh-action → kustomize edit set image → kubectl apply -k
    # → rollout status → при провале rollout undo

  verify:
    name: Verify deployed version
    needs: deploy
    # curl /health → сравнение тега → /health четырёх сервисов изнутри
```

Полный файл — [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml).

Ключевые фрагменты:

Джоба `release` (сборка одного сервиса из матрицы):

```yaml
      - name: Build and push ${{ matrix.name }}
        uses: docker/build-push-action@v6
        with:
          context: ${{ matrix.context }}
          push: true
          tags: |
            ${{ env.IMAGE_PREFIX }}/${{ matrix.name }}:sha-${{ github.sha }}
            ${{ env.IMAGE_PREFIX }}/${{ matrix.name }}:latest
          cache-from: type=gha,scope=${{ matrix.name }}
          cache-to: type=gha,mode=max,scope=${{ matrix.name }}
```

Деплой (основная часть скрипта):

```bash
DEPLOYS="gateway auth-user-service restaurant-service reservation-service review-service"
TAG="sha-$COMMIT_SHA"

cd /opt/myproject
git fetch origin
git reset --hard origin/main

cd /opt/myproject/project/k8s/overlays/prod
for svc in $DEPLOYS; do
  kustomize edit set image "$IMAGE_PREFIX/$svc=$IMAGE_PREFIX/$svc:$TAG"
done

# k3d не видит образы docker-демона хоста: их нужно импортировать в узлы,
# иначе поды уходят в ImagePullBackOff. Сам импорт образы НЕ скачивает —
# он берёт их из локального docker, поэтому сначала docker pull.
cd /opt/myproject/project
for svc in $DEPLOYS; do
  docker image inspect "$IMAGE_PREFIX/$svc:$TAG" >/dev/null 2>&1 \
    || docker pull "$IMAGE_PREFIX/$svc:$TAG"
done
k3d image import $(for svc in $DEPLOYS; do echo "$IMAGE_PREFIX/$svc:$TAG"; done) \
  -c restaurant-booking

kubectl apply -k k8s/overlays/prod

for d in $DEPLOYS; do
  if kubectl -n "$NAMESPACE" rollout status "deploy/$d" --timeout=180s; then
    ROLLED="$ROLLED $d"
  else
    ROLLOUT_OK=0; break
  fi
done

if [ "$ROLLOUT_OK" -ne 1 ]; then
  for d in $ROLLED; do kubectl -n "$NAMESPACE" rollout undo "deploy/$d"; done
  exit 1
fi
```

> **Важно про k3d.** `k3d image import` **не скачивает образы** — он берёт их
> из локального Docker-демона (`couldn't be found in the container runtime`,
> если образа нет). Поэтому перед импортом нужен `docker pull`. На сервере
> Docker должен быть залогинен в GHCR (`docker login ghcr.io -u <логин>`)
> или пакеты должны быть публичными. `imagePullSecret` в манифестах k3d
> **не использует**: `kubelet` внутри узла-контейнера не читает
> `~/.docker/config.json` хоста. Для managed Kubernetes импорт не нужен —
> там `ghcr-pull` работает как обычно.

Проверка тега в `verify` — защита от «зелёного» пайплайна, который на самом
деле ничего не обновил:

```bash
expected="$IMAGE_PREFIX/gateway:sha-$COMMIT_SHA"
actual=$(kubectl -n restaurant get deploy gateway \
  -o jsonpath='{.spec.template.spec.containers[0].image}')
test "$expected" = "$actual"
```

---

## 6. Секреты репозитория

Settings → Secrets and variables → Actions. Значения в отчёт **не вписываются**.

| Секрет | Что это | Используется |
|---|---|---|
| `SSH_HOST` | внешний IP сервера | `deploy`, `verify` |
| `SSH_PORT` | `22` | `deploy`, `verify` |
| `SSH_USER` | `allah` | `deploy`, `verify` |
| `SSH_KEY` | приватный deploy-ключ целиком | `deploy`, `verify` |
| `GITHUB_TOKEN` | встроенный, автоматически | `release` (push в GHCR) |

`SSH_KEY` — тот же ключ, что в ДЗ6 (`~/.ssh/gh_deploy`), если он уже
добавлен в `~/.ssh/authorized_keys` на сервере. Иначе — сгенерировать заново
по инструкции из [CI/CD и автодеплой §3.1](ci-cd-autodeploy.md#31-генерация-ключа).

> `appleboy/ssh-action@v1.2.0` не принимает `known_hosts` (это warning, не
> ошибка), поэтому параметр убран: пакет-версия action указана явно.
> Если нужна строгая проверка host key — `fingerprint: ${{ secrets.SSH_FINGERPRINT }}`.

---

## 7. Настройка один раз

### 7.1 GitHub

1. Settings → Actions → General → Workflow permissions →
   **Read and write permissions** (иначе `GITHUB_TOKEN` не сможет пушить в GHCR).
2. Проверить secrets из §6.

### 7.2 Сервер

```bash
# kustomize нужен в PATH (в CI он уже есть вместе с kubectl)
sudo apt install -y kustomize      # Ubuntu 26.04: 5.8.x
kustomize version

# pull-secret для GHCR: PAT (classic) со scope read:packages
kubectl -n restaurant create secret docker-registry ghcr-pull \
  --docker-server=ghcr.io \
  --docker-username=<github-логин> \
  --docker-password=<PAT>

kubectl -n restaurant get secret ghcr-pull -o jsonpath='{.type}'
# kubernetes.io/dockerconfigjson
```

Проверить, что образ тянется:

```bash
docker login ghcr.io -u <github-логин>      # вставить PAT
docker pull ghcr.io/nillkiga/restaurant-booking/gateway:latest
```

> **Про `k3d image import` и pull-secret.** В k3d `imagePullSecret` из
> манифестов **не спасает**: `kubelet` живёт внутри узла-контейнера и не
> знает про `~/.docker/config.json` хоста. Поэтому в пайплайне есть
> `k3d image import`: он берёт образ из registry на хосте (под твоим
> `docker login`) и заливает его в узлы. `ghcr-pull` в манифестах нужен для
> настоящего managed-кластера, где pull-secret читается нормально.
>
> `k3d image import` работает и без `docker login`, если пакеты GHCR
> публичные (Package settings → Change visibility → Public).

> На хосте сервера Docker должен видеть тот же kubeconfig, что и у `kubectl`
> (по умолчанию `~/.kube/config`). Если k3d создан от `root`-а — выполнять
> `kubectl`-команды из-под того же пользователя, под которым запускается
> `appleboy/ssh-action` (`allah`).

> Файл `scripts/k8s-deploy.sh` теперь хранится в Git с битом `+x`
> (`git update-index --chmod=+x`), так что `chmod` больше не нужен. Если
> `Permission denied` всё-таки появился — значит, клон старый: `chmod +x`.

### 7.3 Первый ручной прогон

```bash
cd /opt/myproject/project
./scripts/k8s-deploy.sh latest
```

Если всё прошло — дальше CI делает то же самое на каждый пуш.

---

## 8. Проверка пайплайна

1. Каталог: `https://github.com/Nillkiga/ITMO-ACS-Backend-2026-project/actions`.
2. Ожидаемая цепочка джоб: `CI (lint + config)` → `Release images (GHCR)`
   → `Deploy to cluster` → `Verify deployed version`.
3. Зелёный прогон — 5 release-джоб в матрице + 4 основные.
4. На сервере:

```bash
kubectl -n restaurant get deploy -o wide
kubectl -n restaurant get pods
kubectl -n restaurant rollout history deploy/gateway
curl -i http://127.0.0.1:8010/health
```

5. В GHCR: Packages → `restaurant-booking/gateway` и т.д., у каждого тега
   `sha-…` видны дата и коммит.

### Как воспроизвести автоматический откат

```bash
# 1. временно уроним образ (например, сломанный ENV) и запушь в main
# 2. rollout status упал → ci-пайплайн выполнил rollout undo
kubectl -n restaurant rollout history deploy/auth-user-service
#   REVISION 3  ← сломанная
#   REVISION 2  ← к ней откатились
kubectl -n restaurant rollout status deploy/auth-user-service
#   deployment "auth-user-service" successfully rolled out
```

На снимке логов джобы `deploy` видно `::error::rollout failed, откатываем: …`
и повторный `kubectl get pods`.

---

## 9. Сборка отчёта: что приложить

Отчёт собран **по официальному шаблону** (`Шаблон отчёта (бэкенд разработка).pdf`):
титул, разделы «Задача» → «Ход работы» → «Вывод».

Файл: `reports/Отчет_ДЗ8_CICD_Cloud.docx`. В нём уже есть весь текст,
таблицы, схема и 5 скриншотов; пустыми остались места для рисунков 2 и 7:

1. Схема пайплайна (§2).
2. `deploy.yml` на GitHub.
3. Все 8 зелёных проверок в Actions.
4. Лог джобы `Deploy to cluster` (строка `Successfully imported 5 image(s)`).
5. `kubectl -n restaurant get deploy -o wide` — образы с `sha-…`.
6. `curl http://127.0.0.1:8010/health`.
7. `kubectl rollout history deploy/gateway`.
8. Страница пакетов GHCR с тегами `sha-…`.

Скриншоты можно вставить вручную (Word) или положить в `reports/img/` с
именами `01-pipeline.png` … `08-ghcr.png` и пересобрать отчёт.

---

## 10. Ошибки, с которыми столкнулись

| Симптом | Причина | Решение |
|---|---|---|
| `tsc упал в: gateway` | `project/gateway` — обычный JS (`server.js`), `tsconfig.json` нет | из `ci` убрали `tsc` для gateway, добавили `node --check gateway/server.js` |
| `k3d: command not found` в джобе `deploy` | `appleboy/ssh-action` запускает non-interactive shell и **не читает `~/.bashrc`**; `k3d` ставится в `~/.local/bin` (по инструкции ЛР7) | `export PATH="$HOME/.local/bin:/usr/local/bin:$PATH"` в начале SSH-скрипта (+ явная проверка `command -v k3d`) |
| `couldn't be found in the container runtime` / `no valid images specified` | `k3d image import` **не тянет образы сам** — он ищет их в локальном docker; `docker pull` не делался | перед импортом `docker pull` для отсутствующих образов (и в CI, и в `k8s-deploy.sh`) |
| `Missing kustomization file 'kustomization.yaml'` | `kustomize edit set image` ищет `kustomization.yaml` в текущем каталоге | скрипт делает `cd k8s/overlays/prod` перед `edit` |
| `ImagePullBackOff` у новых подов | k3d-узел не видит `imagePullSecret` хоста | `k3d image import` всех 5 образов перед `kubectl apply -k` |
| `Permission denied` при `./scripts/k8s-deploy.sh` | в Git не было бита `+x` | `git update-index --chmod=+x project/scripts/k8s-deploy.sh` (уже сделано) |
| `rollout failed, откатываем:` и старые поды остались | откат сработал только для уже обновлённых Deployment, но новые ревизии были Broken | после отката `rollout undo` возвращает `Running`-ревизию; проверить `kubectl rollout history` |

### Почему `k3d` не виден по SSH

`appleboy/ssh-action` выполняет скрипт через `sh -c` без `-l`, поэтому
`~/.bashrc` и `~/.profile` не подхватываются. `k3d` из ЛР7 установлен в
`~/.local/bin` — он в `PATH` только у интерактивного shell. Варианты:

1. **в скрипте** — `export PATH="$HOME/.local/bin:$PATH"` (сделано);
2. **на сервере** — перенести в системный путь:
   ```bash
   sudo install -m 755 ~/.local/bin/k3d /usr/local/bin/k3d
   ```
3. **в secrets** — добавить `K3D_BIN` с абсолютным путём.

Вариант 1 работает без прав root, поэтому выбран по умолчанию. Проверить:

```bash
ssh allah@82.179.250.71 'command -v k3d || echo "нет k3d в PATH"'
# если пусто — k3d лежит в ~/.local/bin
ssh allah@82.179.250.71 'ls -l ~/.local/bin/k3d'
```

---

## 11. Ограничения

| Ограничение | Почему |
|---|---|
| Один сервер и один узел k3d | **SPOF** — если сервер недоступен, пайплайн тоже бесполезен |
| Деплой по SSH | нет GitOps: кластер не «смотрит» в Git сам, это push-модель |
| k3d, а не managed Kubernetes | в дизайне ДЗ7 целевой — Managed Kubernetes; здесь реализован локальный кластер по причине ресурсов |
| Нет тестов приложения | `tsc` проверяет типы, но не поведение (юнит-тесты в проекте отсутствуют) |
| Откат только приложения | `kubectl rollout undo` откатывает Deployment; если сломан манифест с новым ресурсом, откатывать нужно руками |
| Миграции схемы БД не автоматизированы | TypeORM `synchronize` — учебный режим; в проде нужен отдельный job миграций до rollout |
| `verify` бьёт в `127.0.0.1:8010` | gateway опубликован только на localhost; публичный доступ настроен через SSH-туннель (ЛР7) |

---

## 12. Отличия и ограничения по сравнению с ДЗ6

Старый Compose-деплой сохранён в `archive/hw6-compose/deploy.compose.yml`.

| | ДЗ6 (`ci-cd-autodeploy.md`) | ДЗ8 (этот документ) |
|---|---|---|
| Цель деплоя | Docker Compose на сервере | кластер k3d |
| Артефакт | нет (сборка на сервере) | образ в GHCR с immutable-тегом |
| Применение | `docker compose up -d` | `kubectl apply -k` + rollout |
| Проверка | HTTP healthcheck compose | `/health` + сравнение тега + health изнутри |
| Откат | отсутствует | `kubectl rollout undo` |
| Триггер | push в `main` | push в `main` + `workflow_dispatch` |

---

## См. также

- [Развёртывание в Kubernetes](kubernetes-deployment.md)
- [Технический дизайн облака](cloud-technical-design.md)
- [CI/CD и автодеплой (ДЗ6)](ci-cd-autodeploy.md)
- [Отчёты и шаблоны](reports-and-templates.md)
- [`.github/REGISTRY.md`](../.github/REGISTRY.md) — настройка GHCR
