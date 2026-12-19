# CI/CD и автодеплой

> **Документ про ДЗ6** — деплой через SSH в Docker Compose. Пайплайн для
> Kubernetes (GHCR + kustomize) описан отдельно: см.
> [CI/CD для облака](ci-cd-cloud.md). Секция «Секреты репозитория» ниже
> по-прежнему актуальна.

Всё про автоматическое развёртывание: GitHub Actions, SSH-секреты, ключи,
healthcheck в пайплайне и разбор реальных проблем.

---

## 1. Зачем

Ручной деплой — это `ssh`, `git pull`, `docker compose up`, проверка. Каждый раз
вручную и с ошибками. CI/CD делает это при каждом пуше в `main`.

Пайплайн проекта:

```
push в main
   │
   ├── check   : docker compose config (валидация)
   ├── build   : docker compose build --pull
   ├── deploy  : appleboy/ssh-action → git reset → docker compose up -d
   └── healthcheck : ./scripts/healthcheck.sh
```

---

## 2. Workflow

`.github/workflows/deploy.yml`:

```yaml
name: Deploy

on:
  push:
    branches: [main]
    paths-ignore: ['**/*.md', '**/*.pdf', '**/*.docx']
  workflow_dispatch:

jobs:
  check:
    name: Check compose file
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v4
      - name: Validate docker compose config
        working-directory: project
        run: docker compose --env-file .env.ci config --quiet

  build:
    name: Build images
    needs: check
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v4
      - name: Build docker images
        working-directory: project
        run: docker compose --env-file .env.ci build --pull

  deploy:
    name: Deploy to server
    needs: build
    runs-on: ubuntu-24.04
    steps:
      - name: Deploy via SSH
        uses: appleboy/ssh-action@v1.2.0
        with:
          host: ${{ secrets.SSH_HOST }}
          username: ${{ secrets.SSH_USER }}
          key: ${{ secrets.SSH_KEY }}
          port: ${{ secrets.SSH_PORT }}
          known_hosts: ${{ secrets.SSH_KNOWN_HOSTS }}
          script: |
            cd /opt/myproject
            git fetch origin
            git reset --hard origin/main
            cd project
            docker compose up -d --remove-orphans
            sleep 10

  healthcheck:
    name: Health check
    needs: deploy
    runs-on: ubuntu-24.04
    steps:
      - name: Check all services
        uses: appleboy/ssh-action@v1.2.0
        with:
          host: ${{ secrets.SSH_HOST }}
          username: ${{ secrets.SSH_USER }}
          key: ${{ secrets.SSH_KEY }}
          port: ${{ secrets.SSH_PORT }}
          known_hosts: ${{ secrets.SSH_KNOWN_HOSTS }}
          script: |
            cd /opt/myproject/project
            chmod +x scripts/healthcheck.sh
            ./scripts/healthcheck.sh
```

Что важно:

| Механизм | Зачем |
|---|---|
| `paths-ignore` | коммиты только с документацией не деплоят |
| `needs:` | джобы идут по цепочке, упавшая останавливает следующие |
| `--env-file .env.ci` | фиктивные секреты в CI |
| `git reset --hard` | сервер приводится ровно к `origin/main` |
| `--remove-orphans` | удаляются контейнеры удалённых сервисов |

---

## 3. Секреты репозитория

Settings → Secrets and variables → Actions → New repository secret.

| Секрет | Значение |
|---|---|
| `SSH_HOST` | внешний IP сервера |
| `SSH_PORT` | `22` |
| `SSH_USER` | `allah` |
| `SSH_KEY` | **приватный** ключ целиком, с `BEGIN`/`END` |
| `SSH_KNOWN_HOSTS` | публичный ключ хоста в формате `host type base64` |

### 3.1 Генерация ключа

```powershell
ssh-keygen -t ed25519 -C "github-actions-deploy" -f "$HOME\.ssh\gh_deploy" -N '""'
```

Публичную часть на сервер:

```powershell
type $HOME\.ssh\gh_deploy.pub | ssh allah@82.179.250.71 "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 700 ~/.ssh && chmod 600 ~/.ssh/authorized_keys"
```

Проверка (обязательно до настройки GitHub):

```powershell
ssh -i $HOME\.ssh\gh_deploy allah@82.179.250.71 "echo OK"
```

Если не вывело `OK` — ключ не рабочий, в GitHub идти бессмысленно.

В `SSH_KEY` вставляется **приватный** файл `gh_deploy` целиком.

### 3.2 `SSH_KNOWN_HOSTS`

```bash
cat /etc/ssh/ssh_host_ed25519_key.pub
```

Результат `ssh-ed25519 AAAAC3...`, добавь перед ним хост:

```
82.179.250.71 ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI...
```

> Это **публичный ключ хоста**, не fingerprint `SHA256:...`. `ssh-keyscan` на
> старом клиенте Windows может не сработать (`unsupported KEX method`), тогда
> берут ключ с сервера напрямую.

---

## 4. Проверка пайплайна

```bash
# локально проверить compose
cd /opt/myproject/project
docker compose --env-file .env.ci config --quiet
docker compose --env-file .env.ci build --pull
```

После пуша открыть:

```
https://github.com/<owner>/<repo>/actions
```

Смотреть по джобам: `Check compose file` → `Build images` → `Deploy to server` →
`Health check`.

---

## 5. Проблемы и решения

### 5.1 `ssh: handshake failed: unable to authenticate`

```
ssh: unable to authenticate, attempted methods [none publickey]
```

**Причина:** в `SSH_KEY` лежит не тот ключ, чей публичный есть в
`~/.ssh/authorized_keys` сервера. Или вставлен **публичный** ключ вместо
приватного.

**Решение:**

1. Проверь локально: `ssh -i <ключ> allah@82.179.250.71 "echo OK"`.
2. В `SSH_KEY` — содержимое файла **без** `.pub`, с
   `-----BEGIN OPENSSH PRIVATE KEY-----` и `-----END OPENSSH PRIVATE KEY-----`.

### 5.2 `Warning: Unexpected input(s) 'known_hosts'`

```
valid inputs are ['host', 'port', 'passphrase', 'username', ... 'script', ...]
```

`appleboy/ssh-action@v1.2.0` не принимает `known_hosts`. Варианты:

- убрать параметр (предупреждение, не ошибка);
- использовать `fingerprint: ${{ secrets.SSH_FINGERPRINT }}` с
  `SHA256:...` от `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`.

### 5.3 `curl: (28) timed out` в healthcheck

Сервер ушёл в swap. Проверь `free -h`, останови лишнее (`docker compose stop`,
`k3d cluster delete`).

### 5.4 healthcheck FAILED при `Up` контейнерах

Скрипт проверяет не те порты. Решение — проверять изнутри контейнера:

```bash
docker compose exec -T auth-user-service node -e "fetch('http://127.0.0.1:8001/').then(()=>process.exit(0)).catch(()=>process.exit(1))"
```

### 5.5 `.env` пропал после деплоя

`git reset --hard` не восстанавливает файлы, которых нет в Git. `.env` хранится
на сервере отдельно; `init-env.sh` создаёт его только если файла нет.

### 5.6 Удалённые из репозитория файлы остаются на сервере

`git reset --hard` не удаляет неотслеживаемые файлы. Для полной чистоты —
`git clean -fdx` (осторожно, удалит `.env`).

### 5.7 `docker compose up` падает на `${X:?}`

Нет `.env` на сервере. Создай:

```bash
cd /opt/myproject/project
./scripts/init-env.sh
```

---

## 6. Ограничения текущего пайплайна (ДЗ6)

> Этот документ описывает **ДЗ6** — деплой через Docker Compose. Для
> registry + kustomize + Kubernetes см. [CI/CD для облака](ci-cd-cloud.md).

| Ограничение | Что можно сделать |
|---|---|
| Нет отката | хранить предыдущий тег образа, `docker compose up` на него |
| Нет HTTPS | Let's Encrypt + nginx |
| `git reset --hard` без `clean` | добавлять `git clean -fd` осознанно |
| Healthcheck только HTTP | добавить проверку БД и RabbitMQ |
| Нет сборки в registry | `docker buildx` + push в GHCR, на сервере `docker compose pull` |

---

## 7. Альтернативы

| Инструмент | Особенность |
|---|---|
| GitLab CI | `.gitlab-ci.yml`, runners |
| Drone | лёгкий, но нужен self-hosted |
| Ansible + GitHub Actions | `playbooks/deploy.yml` из проекта |
| ArgoCD / Flux | GitOps, синхронизация кластера с Git |

В проекте есть ручной вариант — `ansible-playbook playbooks/deploy.yml`
(см. [автоматизацию настройки сервера](server-automation-settings.md)).

---

## См. также

- [Архитектура приложения и сервисы](architecture-and-services.md)
- [Автоматизация настройки сервера](server-automation-settings.md)
- [Развёртывание в Kubernetes](kubernetes-deployment.md)
