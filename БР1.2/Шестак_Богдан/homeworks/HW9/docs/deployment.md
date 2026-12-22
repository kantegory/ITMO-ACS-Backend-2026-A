# Запуск

## Docker Compose

Необходимы Docker Engine и Docker Compose. Из каталога `labs/lab7`:

```bash
cp .env.example .env
```

В Windows cmd вместо `cp` используйте `copy`.
В `.env` задайте собственные `SECRET_KEY`, `POSTGRES_PASSWORD`,
`RABBITMQ_PASSWORD`. Для текущей сборки URL подключения используйте пароли
из латинских букв и цифр; специальные символы требуют корректного URL-кодирования.
Не добавляйте `.env` в Git.

```bash
docker compose up -d --build --wait
docker compose ps
curl -fsS http://127.0.0.1:8021/health
```

Swagger: <http://localhost:8021/docs>.
При первом запуске PostgreSQL создаёт базы, а сервисы — таблицы.
Это не перенос ранее сохранённых записей из SQLite.

Остановка без удаления именованных томов:

```bash
docker compose down
```

Не используйте `down -v`, если требуется сохранить данные.

## Существующий Kubernetes-стенд

Кластер k3d: `job-search`, контекст: `k3d-job-search`, namespace: `job-search`.
Манифесты находятся в `labs/lab7/k8s`.

На сервере:

```bash
export PATH="$HOME/.local/bin:$PATH"
kubectl --context k3d-job-search -n job-search get pods,svc,pvc,ingress
curl -fsS http://127.0.0.1:8081/health
```

Для нового окружения предварительно нужны Docker, k3d, kubectl, сам кластер,
импорт образов и Secret `job-search-secrets` с ключами `SECRET_KEY`,
`POSTGRES_PASSWORD`, `RABBITMQ_PASSWORD`. Один `kubectl apply` не создаёт
образы или секреты. Pipeline ДЗ8 рассчитан на уже подготовленный кластер.

## Доступ с ПК

В отдельном окне cmd выполните:

```cmd
ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -L 8081:127.0.0.1:8081 keksik@82.179.250.71
```

Оставьте окно открытым. После подключения:

- Swagger: <http://localhost:8081/docs>;
- OpenAPI: <http://localhost:8081/openapi.json>;
- health: <http://localhost:8081/health>.

Не путайте порты: 8020 — прежняя ЛР4, 8021 — Compose ЛР7,
8081 — Kubernetes ЛР7.

## Сборка этой документации

Из каталога HW9 на ПК с установленным uv:

```cmd
uv run --python 3.11 --with-requirements requirements-docs.txt mkdocs build --strict
uv run --python 3.11 --with-requirements requirements-docs.txt mkdocs serve -a 127.0.0.1:8008
```

Сайт: <http://127.0.0.1:8008>. Остановка сервера документации: Ctrl+C.
Статическая сборка находится в `site/`.
