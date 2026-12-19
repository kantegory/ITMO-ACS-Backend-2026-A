# Деплой в Kubernetes и CI/CD

## Кластер

- k3d-кластер `restaurant-booking` на сервере `82.179.250.71` (1 server + 1 agent).
- Namespace: `restaurant` (приложение), `restaurant-data` (БД, RabbitMQ, бэкап),
  `monitoring` (Prometheus, Grafana, Loki, Promtail, экспортеры).
- Внешний вход: nginx на порту `82` → `127.0.0.1:8010` (порт gateway, прокинутый k3d).

```mermaid
flowchart LR
    Dev -->|git push main| GH[GitHub Actions]
    GH --> CI[ci: compose config, tsc, kustomize]
    CI --> REL[release: build 5 образов → GHCR sha-commit]
    REL --> DEP[deploy по SSH: git reset, kustomize, k3d import, kubectl apply, rollout]
    DEP --> VER[verify: /health, тег образа, health сервисов, pg_stat_replication]
    VER --> SITE[docs: mkdocs build --strict → GitHub Pages]
```

## CI/CD (`.github/workflows/deploy.yml`)

| Job | Что делает |
|---|---|
| `ci` | `docker compose config`, `tsc --noEmit` (4 сервиса), `node --check` gateway, `kubectl kustomize` prod overlay |
| `release` | сборка и пуш 5 образов в GHCR с тегом `sha-<commit>` (immutable) + `latest` |
| `deploy` | по SSH: `git reset --hard origin/main`, `kustomize edit set image`, `k3d image import`, `kubectl apply -k k8s/overlays/prod`, рендер и применение репликации (`render-db-topology.sh`), `rollout status` Deployment и StatefulSet |
| `verify` | gateway `/health` снаружи, проверка тега образа, `/health` 4 сервисов изнутри кластера, streaming-реплика у каждой БД |

Документация собирается отдельным workflow `.github/workflows/docs.yml`
(`mkdocs build --strict` → GitHub Pages).

## Ручной деплой

```bash
export PATH=$HOME/.local/bin:/usr/local/bin:$PATH
cd /opt/myproject/project
kubectl apply -k k8s/overlays/prod
for db in auth-db restaurant-db reservation-db review-db; do
  bash scripts/render-db-topology.sh "$db" | kubectl apply -f -
done
kubectl -n restaurant rollout status deploy/gateway --timeout=180s
```

## Документация

- `mkdocs serve` — предпросмотр портала локально (`http://127.0.0.1:8000`).
- `mkdocs build --strict` — строгая проверка сборки.
- Публикация: `Settings → Pages → Source: GitHub Actions`, workflow `docs.yml`.

Подробнее: [project/k8s/NAMESPACES.md](https://github.com/Nillkiga/ITMO-ACS-Backend-2026-project/blob/main/project/k8s/NAMESPACES.md),
[project/k8s/STATEFULSET.md](https://github.com/Nillkiga/ITMO-ACS-Backend-2026-project/blob/main/project/k8s/STATEFULSET.md).
