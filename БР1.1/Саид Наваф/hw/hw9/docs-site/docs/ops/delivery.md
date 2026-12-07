# Доставка в k3d

Приложение работает в локальном Kubernetes-кластере k3d из трёх узлов (WSL 2). Облачный кластер Yandex Cloud из дизайна ДЗ7 не использовался: к облаку не привязан платёжный аккаунт.

## Кластер

```bash
k3d cluster create jobsearch --servers 1 --agents 2 --api-port 6550 -p 8081:80@loadbalancer \
  --k3s-node-label topology.kubernetes.io/zone=ru-central1-a@server:0 \
  --k3s-node-label topology.kubernetes.io/zone=ru-central1-b@agent:0 \
  --k3s-node-label topology.kubernetes.io/zone=ru-central1-d@agent:1
```

Три «зоны» это метки на узлах одной машины. Приложение доступно на `http://jobsearch.localtest.me:8081`.

## Манифесты

Папка `hw/hw8/k8s` содержит манифесты namespace `prod`: ConfigMap, StatefulSet PostgreSQL, Deployment приложения (3 реплики, пробы, лимиты), PodDisruptionBudget и HPA, Ingress, NetworkPolicy. Образ в `03-app.yaml` задан плейсхолдером `IMAGE_PLACEHOLDER`, его подставляет пайплайн. Секреты `db-credentials` и `app-secrets` создаются в кластере командами `kubectl create secret` и в репозитории не хранятся.

## Пайплайн

Workflow `.github/workflows/hw8-ci-cd.yml` запускается при push в ветки `feat/hw8` и `feat/hw9` (если изменился код приложения, манифесты или сам workflow) и вручную.

```mermaid
flowchart LR
    changes["changes"] --> lint["lint-test"]
    lint --> build["build-push<br/>образ в ghcr.io"]
    changes --> validate["validate-manifests<br/>dry-run=server"]
    build --> deploy["deploy<br/>apply, rollout status,<br/>автооткат, smoke-тест"]
    validate --> deploy
```

| Джоб | Что делает |
|---|---|
| `changes` | определяет, изменились ли код приложения и манифесты |
| `lint-test` | `gofmt` (предупреждение), `go vet`, `go test`, `go build` |
| `build-push` | собирает образ и публикует в `ghcr.io` с тегом, равным SHA коммита |
| `validate-manifests` | `kubectl apply --dry-run=server` на runner'е в WSL |
| `deploy` | применяет манифесты с новым образом, ждёт `rollout status`, при неудаче откатывается, проверяет API через Ingress |

Деплой выполняется от ServiceAccount `ci-deployer` с правами только в namespace `prod` (без доступа к секретам и без удаления). Откат вручную: workflow `hw8-rollback.yml` с номером ревизии.

!!! note "Зависимости стенда"
    Джобы `validate-manifests` и `deploy` выполняет self-hosted runner с меткой `k3d-wsl`. Пайплайн работает только пока запущены WSL, кластер и этот runner.
