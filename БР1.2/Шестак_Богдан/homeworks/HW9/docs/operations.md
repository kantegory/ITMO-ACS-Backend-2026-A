# CI/CD и диагностика

## Pipeline ДЗ8

Workflow: `.github/workflows/deploy-lab7.yml`, ветка развёртывания: `lab7`.

**Test and build images:** проверка исходников и манифестов, тесты API Gateway,
сборка пяти образов, compileall и pip check в образах, подготовка артефакта.

**Deploy to existing k3d cluster:** доставка артефакта по SSH, docker load,
k3d image import, server-side dry-run, kubectl apply, ожидание rollout,
проверки `/health` и `/openapi.json`.

Образы приложения получают тег полного SHA коммита. Registry не используется:
образы доставляются архивом через GitHub Actions Artifact.
На pull request выполняется CI, но не деплой на сервер.

Secret приложения уже должен существовать в кластере. SSH-доступ настраивается
через GitHub Secrets, ключ хоста проверяется по known_hosts.
Автоматического отката и миграций схемы БД в pipeline нет.

## Диагностика на сервере

```bash
export PATH="$HOME/.local/bin:$PATH"
kubectl --context k3d-job-search -n job-search get pods,pvc,ingress
kubectl --context k3d-job-search -n job-search get deployments -o wide
kubectl --context k3d-job-search -n job-search logs deployment/api-gateway --tail=50
curl -fsS http://127.0.0.1:8081/health
```

Health API Gateway проверяет доступность самого gateway, а не автоматически
всех зависимостей. Проверяйте также готовность подов и пользовательский сценарий.

| Симптом | Проверка |
|---|---|
| Connection refused на ПК | Открыт ли SSH-туннель, не занят ли локальный порт |
| Красная переменная Postman | Активное окружение, точное имя и значение |
| 401 Invalid token | Повторный вход, корректный Bearer Token, отсутствие дублирующего заголовка |
| 404 от Traefik | Ingress и его backend |
| CrashLoopBackOff | Логи контейнера и события пода |
| Init:0/1 | Готовность PostgreSQL и RabbitMQ |

Не удаляйте PVC для обычной диагностики: это может привести к потере данных.
Замена пароля в Kubernetes Secret сама по себе не меняет пароль уже
инициализированного пользователя PostgreSQL или RabbitMQ.

## Безопасность документации

- Не публикуйте `.env`, приватные ключи, пароли и действующие токены.
- Перед экспортом Postman проверьте переменные, заголовки и сохранённые ответы.
- Kubernetes Secret сам по себе не означает шифрование данных в хранилище.
- Доступ к учебному API с ПК выполняется через SSH-туннель.
- Резервное копирование и восстановление нужно проверять отдельно от rollout.
