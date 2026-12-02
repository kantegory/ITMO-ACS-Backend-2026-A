# ДЗ8. CI/CD для облачной инфраструктуры

Автоматический пайплайн для `job-search-api`: GitHub Actions собирает образ, публикует его в ghcr.io и
выкатывает в Kubernetes-кластер k3d (`prod`). Отчёт: `ДЗ8_Саид Наваф_БР1.1.pdf`.

## Схема

```
push в feat/hw8
   |
   v
changes -> lint-test -> build-push (ghcr.io, тег = SHA) -> validate-manifests -> deploy
(GitHub)   (GitHub)     (GitHub)                            (runner в WSL)       (runner в WSL)
                                                             dry-run=server      apply, rollout status,
                                                                                 автооткат, smoke-тест
```

Workflow на GitHub лежат в `.github/workflows/` (копии: `workflows/`):
- `hw8-ci-cd.yml` - основной пайплайн;
- `hw8-rollback.yml` - ручной откат (Run workflow, можно указать ревизию).

## Состав

| Путь | Назначение |
|---|---|
| `k8s/` | Манифесты `prod` (копия ЛР7); в `03-app.yaml` образ заменён на `IMAGE_PLACEHOLDER` |
| `rbac/ci-rbac.yaml` | ServiceAccount `ci-deployer`, Role и RoleBinding только в `prod`, без доступа к secrets и удаления |
| `scripts/make-ci-kubeconfig.sh` | Собирает kubeconfig деплоера на машине runner (вне репозитория) |

## Что не хранится в репозитории

Токены, kubeconfig и пароли. Секреты `db-credentials` и `app-secrets` созданы в кластере вручную в ЛР7,
пайплайн их не трогает. Для публикации образа используется встроенный `GITHUB_TOKEN`.

## Ограничения

- Целевая инфраструктура: локальный k3d, а не Yandex Cloud (как в ЛР7).
- В кластере один компонент (монолит `job-search-api` из ЛР4); пайплайн построен через матрицу и
  фильтры путей, чтобы добавлять сервисы микросервисной схемы из ДЗ4.
- Пайплайн работает, только пока запущены WSL, кластер и self-hosted runner с меткой `k3d-wsl`.
- В проекте нет unit-тестов, шаг `go test` проходит без тестов.
- Манифесты Deployment содержат `replicas: 3`, и каждый деплой возвращает это значение (HPA затем подстраивает).
