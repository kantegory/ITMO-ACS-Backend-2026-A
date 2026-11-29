# 04. Портал документации на MkDocs

## Что такое MkDocs и зачем он проекту

**MkDocs** — генератор статических сайтов из обычных Markdown-файлов. Вы описываете структуру разделов в одном файле `mkdocs.yml`, пишете тексты в папке `docs/`, а на выходе получаете готовый HTML-сайт с навигацией, поиском по всему тексту, подсветкой кода и диаграммами.

В MkDocs удобно собирать документацию по проекту в целом: архитектуру, схемы БД, очереди сообщений, инструкции по запуску и деплою, ADR-решения и встроенную документацию API.

## Установка и важный нюанс на конец 2026 года

Самая популярная тема для MkDocs — **Material for MkDocs** (`mkdocs-material`). В 2026 году вокруг экосистемы произошли важные изменения, которые нужно учитывать при установке:

- Вышел **MkDocs 2.0**, который сломал обратную совместимость со старой системой плагинов и тем.
- Команда **Material for MkDocs** перевела проект в режим поддержки (maintenance mode, обновления безопасности до мая 2027) и рекомендует **фиксировать `mkdocs<2`** (`mkdocs==1.6.1`).
- Параллельно та же команда выпустила преемника — **Zensical** (написан с нуля, совместим с `mkdocs.yml` и повторяет внешний вид Material).

Для ДЗ9 используйте проверенную связку `mkdocs<2` + `mkdocs-material` в виртуальном окружении Python (или в Docker):

```bash
python3 -m venv .venv
source .venv/bin/activate   # на Windows: .venv\Scripts\activate
pip install "mkdocs>=1.6,<2" mkdocs-material mkdocs-swagger-ui-tag
```

Зафиксируйте зависимости в `docs/requirements.txt` (или корневом `requirements-docs.txt`), чтобы сборка в CI не сломалась от случайного обновления до MkDocs 2.0:

```text
mkdocs>=1.6.1,<2.0
mkdocs-material>=9.6,<10.0
mkdocs-swagger-ui-tag>=0.6
```

Локальный предпросмотр с автоперезагрузкой:

```bash
mkdocs serve
# Откроется на http://127.0.0.1:8000
```

Сборка статического сайта в папку `site/`:

```bash
mkdocs build --strict
```

Флаг `--strict` превращает предупреждения (например, битые внутренние ссылки между страницами) в ошибки — удобно использовать в CI.

## Структура портала для микросервисного проекта

```text
project-root/
├── mkdocs.yml
├── requirements-docs.txt
└── docs/
    ├── index.md                    # Обзор проекта, цель, стек, быстрые ссылки
    ├── architecture/
    │   ├── overview.md             # Схема микросервисов (Mermaid), границы ответственности
    │   ├── database.md             # ERD баз данных (database-per-service)
    │   └── messaging.md            # Очереди RabbitMQ / топики Kafka и форматы событий
    ├── api/
    │   ├── overview.md             # Авторизация, формат ошибок, ссылка на Postman
    │   ├── auth-service.md         # Встроенный Swagger UI для auth-service
    │   ├── catalog-service.md      # Встроенный Swagger UI для catalog-service
    │   └── specs/
    │       ├── auth.openapi.yaml
    │       └── catalog.openapi.yaml
    ├── guides/
    │   ├── local-setup.md          # Локальный запуск (Docker Compose, .env)
    │   ├── deployment.md           # Облако, Kubernetes, CI/CD (по итогам ЛР7 и ДЗ8)
    │   └── monitoring.md           # Grafana, Prometheus, Loki, healthcheck (ЛР6)
    └── postman/
        ├── collection.json
        └── local.postman_environment.json
```

## Полезные возможности Material for MkDocs

### 1. Диаграммы Mermaid прямо в Markdown

Вместо картинок, которые невозможно редактировать в Git, рисуйте схемы взаимодействия сервисов и потоки данных текстом. В `mkdocs.yml` достаточно подключить `pymdownx.superfences` с кастомным fence для `mermaid` (пример в [06-examples.md](./06-examples.md)):

````markdown
```mermaid
flowchart LR
    Client --> Ingress
    Ingress --> Auth[Auth Service]
    Ingress --> Booking[Booking Service]
    Booking -->|event: booking.created| MQ[(RabbitMQ)]
    MQ --> Notify[Notification Service]
    Auth --> AuthDB[(Auth Postgres)]
    Booking --> BookingDB[(Booking Postgres)]
```
````

### 2. Вкладки контента и блоки внимания (Admonitions)

Удобно для инструкций под разные ОС или предупреждений о переменных окружения:

```markdown
!!! warning "Секреты"
    Не коммитьте реальные значения `JWT_SECRET` и `DATABASE_URL` в репозиторий — используйте `.env.example`.
```

### 3. Встраивание OpenAPI / Swagger прямо в страницы MkDocs

Плагин `mkdocs-swagger-ui-tag` позволяет вставить интерактивный Swagger UI на любую Markdown-страницу одной строкой:

```markdown
# Auth Service API

<swagger-ui src="./specs/auth.openapi.yaml"/>
```

Спецификации OpenAPI будут отображаться прямо внутри сайта MkDocs без копирования текста вручную.

## Публикация портала (GitHub Pages / GitLab Pages)

MkDocs умеет деплоить сайт одной командой `mkdocs gh-deploy` (пушит собранную папку `site/` в ветку `gh-pages`), но удобнее настроить автоматическую сборку через CI/CD при каждом пуше в `main`:

- **GitHub Pages:** GitHub Actions собирает `mkdocs build --strict` и публикует артефакт через `actions/upload-pages-artifact` + `actions/deploy-pages` (готовый workflow в [06-examples.md](./06-examples.md)). В настройках репозитория (`Settings → Pages → Source`) нужно выбрать **GitHub Actions**.
- **GitLab Pages:** job `pages` в `.gitlab-ci.yml` собирает сайт командой `mkdocs build --strict -d public` и сохраняет папку `public` как `artifacts`.
