# ДЗ8: CI/CD для облачной инфраструктуры (Kubernetes, GitOps)

Отчёт — `ДЗ8_Субботин Александр_БР1.2.pdf` (исходник `report/hw8.typ`).

Пайплайн доставки сервиса аренды в кластер Kubernetes из ЛР7.

```
push в любую ветку / PR                         push в ветку deploy
┌──────────────────────────────────────────┐    ┌──────────────────────────────────────────┐
│ test        go vet + go test -race (×5)  │    │ images  multi-arch (amd64+arm64) → GHCR  │
│ manifests   kustomize build | kubeconform│ →  │         ghcr.io/zzisst/backend-rental-*  │
│ e2e         kind в CI → deploy-app.sh →  │    │         :sha-<commit>                    │
│             /health version == sha →     │    │ gitops  yq: новые теги в                 │
│             newman (ДЗ9) → k6 smoke(ДЗ10)│    │         overlays/gitops → git push       │
└──────────────────────────────────────────┘    └──────────────────┬───────────────────────┘
                                                                   │ git (раз в минуту)
                                                     ┌─────────────▼────────────┐
                                                     │ Argo CD в кластере:      │
                                                     │ sync, prune, selfHeal    │
                                                     └──────────────────────────┘
```

| Файл | Что |
|---|---|
| `.github/workflows/k8s-cicd.yml` | пайплайн (корень репозитория) |
| `labs/lab7/k8s/overlays/gitops/` | overlay под управлением Argo CD, теги меняет только CI |
| `labs/lab7/scripts/deploy-app.sh` | деплой приложения: общий для `up.sh` и CI |
| `argocd/values.yaml`, `argocd/application.yaml` | Argo CD и приложение `rental` |
| `argocd/install.sh` | установка в kind-кластер ЛР7 |

## Почему pull-модель (GitOps)

- у CI нет kubeconfig и доступа к кластеру — в GitHub нечего украсть;
- состояние кластера = содержимое git: видно, какая версия где и кто её выкатил;
- откат — `git revert` коммита «deploy(k8s): sha-…», Argo CD вернёт прежние теги;
- `selfHeal` отменяет ручные правки в кластере (`kubectl edit`), `prune` удаляет лишнее.

## Запуск Argo CD

```bash
cd "БР1.2/Субботин Александр/labs/lab7" && ./scripts/up.sh       # кластер ЛР7
cd ../../homeworks/hw8 && ./argocd/install.sh                    # https://argocd.localtest.me
kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d
```

`REVISION=<ветка> OVERLAY=local ./argocd/install.sh` — следить за другой веткой с локальными
образами (до первой сборки в GHCR).
