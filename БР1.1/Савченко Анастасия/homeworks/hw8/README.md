# ДЗ8. CI/CD для облачной инфраструктуры

Пайплайн GitHub Actions собирает образы микросервисов, загружает их в Yandex Container Registry и обновляет приложение в Managed Kubernetes из ЛР7.

## Файлы

- `.github/workflows/cloud-deploy.yml` — пайплайн;
- `homeworks/hw8/ci-deployer.yaml` — ServiceAccount, Role и RoleBinding для деплоя из CI;
- `homeworks/hw8/kubeconfig.sh` — генерация kubeconfig с токеном ci-deployer;
- `labs/lab7/terraform/ci.tf` — сервисный аккаунт `github-ci` с ролью `container-registry.images.pusher` только на реестр приложения.

## Стадии

| Job | Что делает |
|---|---|
| changes | определяет изменённые сервисы через `dorny/paths-filter`; при изменении манифестов или workflow и при ручном запуске — все четыре |
| test | поднимает стек в docker compose, проверяет `/health`, регистрацию, вход и список ресторанов; проверяет сборку манифестов `kubectl kustomize` |
| build | матрица по изменённым сервисам: `docker build` и `docker push` с тегом из 7 символов SHA коммита |
| deploy | `kubectl set image` для изменённых сервисов, `rollout status --timeout=120s`, при ошибке `rollout undo`, проверка `/health` снаружи |

Запуск: push в ветку `hw8` с изменениями в `labs/lab4`, `labs/lab7/k8s` или в самом workflow, либо вручную.

## Доступ к облаку

| Секрет / переменная | Значение |
|---|---|
| `secrets.YC_SA_KEY` | авторизованный ключ `github-ci` (JSON), только загрузка образов в реестр |
| `secrets.KUBE_CONFIG` | kubeconfig с токеном ServiceAccount `ci-deployer` |
| `vars.REGISTRY_ID` | идентификатор реестра |
| `vars.APP_URL` | `http://<IP ingress>` |

`ci-deployer` может только читать и патчить Deployment, читать ReplicaSet и Pod в namespace `restaurant-booking`. Создать или удалить ресурсы, прочитать секреты или зайти в другой namespace он не может.

```bash
terraform -chdir=labs/lab7/terraform apply
terraform -chdir=labs/lab7/terraform output -raw ci_key
kubectl apply -f homeworks/hw8/ci-deployer.yaml
bash homeworks/hw8/kubeconfig.sh
```

## Откат

Автоматический: если раскатка не завершилась за 120 секунд, job выполняет `kubectl rollout undo`, и старые поды продолжают обслуживать запросы, так как в манифестах `maxUnavailable: 0`.

Ручной: `kubectl -n restaurant-booking rollout undo deployment/<сервис>`. В истории ревизий видно, какой коммит выкатывался (`kubernetes.io/change-cause`).

## Отчёт

[ДЗ8_Савченко Анастасия_БР1.1.pdf](./ДЗ8_Савченко%20Анастасия_БР1.1.pdf)
