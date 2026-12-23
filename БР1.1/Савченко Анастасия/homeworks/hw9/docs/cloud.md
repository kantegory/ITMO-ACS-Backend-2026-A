# Облако и CI/CD

Тот же код, только вместо docker compose Kubernetes в Yandex Cloud. Инфраструктура описана в Terraform, приложение в манифестах Kubernetes. Обновления выкатывает GitHub Actions.

!!! info "Сейчас кластер выключен"
    Managed Kubernetes с Managed PostgreSQL стоят заметных денег даже в простое. Поэтому после проверки
    всё удалено через `terraform destroy`. Поднимается одной командой, примерно за 15 минут.
    Адрес в окружении `cloud` у Postman появится после нового `terraform apply`.

## Что создаёт Terraform

`labs/lab7/terraform`:

- сеть, подсети и NAT-шлюз, у узлов нет публичных адресов;
- Managed Kubernetes 1.33 и группа узлов;
- Managed PostgreSQL 17 с базами `auth_db`, `restaurant_db`, `booking_db`;
- Container Registry для образов;
- сервисные аккаунты, у каждого минимум прав.

## Что крутится в кластере

```mermaid
flowchart TB
    lb[Network Load Balancer] --> ing[ingress-nginx]
    ing --> gw[gateway Deployment]
    gw --> a[auth] & r[restaurant] & b[booking]
    a & r & b --> pg[(Managed PostgreSQL)]
    hpa[HPA] -. масштабирует .-> gw & b
```

Манифесты в `labs/lab7/k8s`, собираются через `kubectl kustomize`. У каждого сервиса есть Deployment, Service, PodDisruptionBudget, readiness- и liveness-пробы на `/health` и `/healthz`.

## Пайплайн

Файл `.github/workflows/cloud-deploy.yml`:

```mermaid
flowchart LR
    push([push]) --> ch[changes] --> t[test] --> bl[build] --> d[deploy]
    d -- rollout не прошёл --> u[rollout undo]
```

| Job | Что делает |
|---|---|
| changes | `dorny/paths-filter` выясняет, какие сервисы поменялись, остальные не пересобираются |
| test | стек в docker compose, регистрация, вход, список ресторанов, `kubectl kustomize` |
| build | образ с тегом из 7 символов SHA, по одному сервису за раз |
| deploy | `kubectl set image`, ждём `rollout status` 120 секунд, при неудаче `rollout undo` |

По одному сервису за раз сборка идёт не от хорошей жизни. При параллельном пуше общих слоёв Container Registry уходил в бесконечное «Retrying in N seconds». На это ушёл целый вечер.

Права у CI урезаны: сервисный аккаунт облака может только пушить в один реестр, ServiceAccount в Kubernetes может только патчить Deployment в своём namespace. Подробности в `homeworks/hw8`.

## Swagger в облаке

Swagger UI живёт в самом шлюзе, поэтому в облаке он открывается по тому же пути: `http://<IP ingress>/api-docs`. В спецификациях сервер указан как `/`, так что «Try it out» шлёт запросы на тот же хост, где открыта страница. Отдельный конфиг под облако не нужен.
