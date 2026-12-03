# ДЗ6: автодеплой через GitHub Actions

Workflow: [`.github/workflows/deploy-malakhov.yml`](../../../../.github/workflows/deploy-malakhov.yml)
(GitHub читает workflow только из корня репозитория).

- Триггер: `push` в `main`, если изменились сервисы (`labs/lab4/services/**`),
  этот compose или сам workflow; плюс ручной запуск `workflow_dispatch`.
- Работает только в форке `alexzomai/ITMO-ACS-Backend-2026-A` (`if: github.repository == ...`).
- Сервер и приложение из ЛР4: https://48-102-171-97.sslip.io

## Схема

```mermaid
sequenceDiagram
    actor Dev as Разработчик
    participant GH as GitHub
    participant B as Actions: build ×7
    participant R as GHCR
    participant D as Actions: deploy
    participant VPS as VPS /opt/rental

    Dev->>GH: git push main
    GH->>B: запуск workflow (matrix по сервисам)
    B->>R: docker build + push :sha, :latest
    B-->>D: needs: build
    D->>VPS: scp docker-compose.yml (ssh deploy@)
    D->>VPS: docker login ghcr.io (GITHUB_TOKEN)
    VPS->>R: docker compose pull
    D->>VPS: docker compose up -d
    D->>VPS: GET /health → version == sha ?
```

## Секреты репозитория

| Секрет | Значение |
|---|---|
| `SSH_HOST` | IP сервера |
| `SSH_USER` | `deploy` — отдельный пользователь, только группа `docker`, без sudo |
| `SSH_KEY` | приватный ключ, созданный только для CI |
| `SSH_KNOWN_HOSTS` | ключ хоста сервера (`ssh-keyscan`), чтобы не отключать проверку |

`GITHUB_TOKEN` выдаётся на время запуска: им пушатся образы в GHCR и сервер
логинится в GHCR для `pull`, после деплоя — `docker logout`.

## Подготовка сервера (один раз)

```bash
useradd -m -s /bin/bash deploy
usermod -aG docker deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
echo 'ssh-ed25519 AAAA... github-actions-deploy' > /home/deploy/.ssh/authorized_keys
chown -R deploy:deploy /opt/rental     # .env с секретами приложения уже там (ЛР4)
```

## Что делает деплой

1. `build` — 7 параллельных джобов (matrix), `docker/build-push-action` с кэшем GHA,
   теги `:<sha>` и `:latest`.
2. `deploy` — копирует `docker-compose.yml` в `/opt/rental`, записывает
   `IMAGE_TAG=<sha>` в `.env`, `docker compose pull && up -d`, чистит старые образы.
3. Smoke test — ждёт, пока `/health` вернёт `version` равный SHA коммита.

Откат: перезапустить workflow старого коммита (Re-run jobs) или на сервере
`sed -i 's/^IMAGE_TAG=.*/IMAGE_TAG=<old-sha>/' .env && docker compose up -d`.

## Проверка

```bash
curl https://48-102-171-97.sslip.io/health
# {"status":"ok","service":"api-gateway","version":"<sha последнего коммита>"}
ssh deploy@48.102.171.97 'cd /opt/rental && docker compose ps'
```
