# 06. Готовые примеры и конфиги

Адаптируйте имена сервисов, маршруты и поля под ваш вариант проекта.

## Минимальный `openapi.yaml` (OpenAPI 3.1)

```yaml
openapi: 3.1.0
info:
  title: Auth Service API
  version: 1.0.0
  description: Сервис аутентификации и управления профилем пользователя.

servers:
  - url: http://localhost:3001
    description: Локальное окружение (Docker Compose)
  - url: https://api.example.com/auth
    description: Облачный кластер (Kubernetes)

tags:
  - name: Auth
    description: Регистрация, вход и обновление токенов
  - name: Health
    description: Проверка доступности сервиса

paths:
  /health:
    get:
      tags: [Health]
      summary: Проверка состояния сервиса
      responses:
        "200":
          description: Сервис работает
          content:
            application/json:
              schema:
                type: object
                required: [status]
                properties:
                  status:
                    type: string
                    example: ok

  /api/auth/login:
    post:
      tags: [Auth]
      summary: Вход пользователя
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/LoginRequest"
      responses:
        "200":
          description: Успешная аутентификация
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/AuthResponse"
        "401":
          $ref: "#/components/responses/Unauthorized"

  /api/auth/me:
    get:
      tags: [Auth]
      summary: Профиль текущего пользователя
      security:
        - bearerAuth: []
      responses:
        "200":
          description: Данные профиля
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/UserProfile"
        "401":
          $ref: "#/components/responses/Unauthorized"

components:
  securitySchemes:
    bearerAuth:
      type: http
      scheme: bearer
      bearerFormat: JWT

  schemas:
    LoginRequest:
      type: object
      required: [email, password]
      properties:
        email:
          type: string
          format: email
          example: ivan@example.com
        password:
          type: string
          format: password
          minLength: 8
          example: StrongPass123!

    AuthResponse:
      type: object
      required: [accessToken]
      properties:
        accessToken:
          type: string
          example: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

    UserProfile:
      type: object
      required: [id, email, name]
      properties:
        id:
          type: string
          format: uuid
          example: 550e8400-e29b-41d4-a716-446655440000
        email:
          type: string
          format: email
          example: ivan@example.com
        name:
          type: ["string", "null"]
          example: Иван Иванов

    ErrorResponse:
      type: object
      required: [code, message]
      properties:
        code:
          type: string
          example: UNAUTHORIZED
        message:
          type: string
          example: Неверный email или пароль

  responses:
    Unauthorized:
      description: Требуется валидный JWT-токен или неверные учётные данные
      content:
        application/json:
          schema:
            $ref: "#/components/schemas/ErrorResponse"
```

## Подключение Swagger UI в Express + TypeScript

```ts
// src/docs/swagger.ts
import fs from "node:fs";
import path from "node:path";
import type { Express } from "express";
import swaggerUi from "swagger-ui-express";
import YAML from "yaml";

export function setupSwagger(app: Express): void {
  const specPath = path.resolve(__dirname, "../../openapi.yaml");
  const rawYaml = fs.readFileSync(specPath, "utf8");
  const spec = YAML.parse(rawYaml);

  // Сырой файл спецификации (удобно для Postman, API Gateway и CI)
  app.get("/openapi.yaml", (_req, res) => {
    res.type("text/yaml").send(rawYaml);
  });

  app.get("/openapi.json", (_req, res) => {
    res.json(spec);
  });

  // Интерактивный Swagger UI
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(spec));
}
```

Если у вас есть API Gateway и вы хотите переключаться между несколькими микросервисами в одном Swagger UI:

```ts
app.use(
  "/api-docs",
  swaggerUi.serve,
  swaggerUi.setup(null, {
    explorer: true,
    swaggerOptions: {
      urls: [
        { url: "/auth/openapi.json", name: "Auth Service" },
        { url: "/catalog/openapi.json", name: "Catalog Service" },
        { url: "/booking/openapi.json", name: "Booking Service" },
      ],
    },
  })
);
```

## Конфигурация `mkdocs.yml`

```yaml
site_name: MyProject — Документация
site_description: Микросервисное бэкенд-приложение (ITMO ACS Backend)
repo_url: https://github.com/username/my-project
repo_name: username/my-project

theme:
  name: material
  language: ru
  features:
    - navigation.tabs
    - navigation.sections
    - navigation.top
    - search.suggest
    - search.highlight
    - content.code.copy
  palette:
    - scheme: default
      primary: indigo
      accent: indigo
      toggle:
        icon: material/brightness-7
        name: Переключить на тёмную тему
    - scheme: slate
      primary: indigo
      accent: indigo
      toggle:
        icon: material/brightness-4
        name: Переключить на светлую тему

plugins:
  - search:
      lang:
        - ru
        - en
  - swagger-ui-tag

markdown_extensions:
  - admonition
  - pymdownx.details
  - pymdownx.tabbed:
      alternate_style: true
  - pymdownx.highlight:
      anchor_linenums: true
  - pymdownx.superfences:
      custom_fences:
        - name: mermaid
          class: mermaid
          format: !!python/name:pymdownx.superfences.fence_code_format

nav:
  - Главная: index.md
  - Архитектура:
      - Обзор системы: architecture/overview.md
      - Базы данных: architecture/database.md
      - Очереди сообщений: architecture/messaging.md
  - API:
      - Общие правила и Postman: api/overview.md
      - Auth Service: api/auth-service.md
      - Catalog Service: api/catalog-service.md
  - Эксплуатация:
      - Локальный запуск: guides/local-setup.md
      - Облачный деплой и CI/CD: guides/deployment.md
      - Мониторинг: guides/monitoring.md
```

## GitHub Actions для публикации MkDocs на GitHub Pages

Файл `.github/workflows/docs.yml`:

```yaml
name: Build and Deploy Docs

on:
  push:
    branches: [main]
    paths:
      - "docs/**"
      - "mkdocs.yml"
      - "requirements-docs.txt"
      - ".github/workflows/docs.yml"
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
          cache: pip
          cache-dependency-path: requirements-docs.txt

      - name: Install MkDocs dependencies
        run: pip install -r requirements-docs.txt

      - name: Build static site
        run: mkdocs build --strict

      - uses: actions/upload-pages-artifact@v3
        with:
          path: site

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```
