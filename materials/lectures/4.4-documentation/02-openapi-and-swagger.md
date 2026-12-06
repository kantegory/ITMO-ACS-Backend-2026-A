# 02. OpenAPI и Swagger в микросервисном проекте

## OpenAPI vs Swagger: в чём разница

Эти термины часто путают, хотя они обозначают разные вещи:

- **OpenAPI Specification (OAS)** — открытый стандарт описания REST API в формате YAML или JSON.
- **Swagger** — экосистема инструментов вокруг спецификации (Swagger UI для визуализации, Swagger Editor для редактирования, Swagger Codegen).

В 1-м семестре (ДЗ2 и ДЗ4) вы уже проектировали OpenAPI-схемы на этапе дизайна. В ДЗ9 спецификация должна отражать **фактически реализованное** API всех ваших микросервисов.

## Актуальные версии OpenAPI (3.0, 3.1, 3.2)

- **OpenAPI 3.0.3** — долгое время был самым распространённым вариантом; использовал собственный диалект JSON Schema (`nullable: true`).
- **OpenAPI 3.1.x** — полностью совместим с **JSON Schema Draft 2020-12**. Вместо `nullable: true` пишется массив типов `type: ["string", "null"]`, добавлена секция `webhooks` на верхнем уровне, поддерживаются `examples` на уровне схем. Это рекомендуемая база для новых спецификаций.
- **OpenAPI 3.2.x** — обратно совместимое развитие 3.1: появились иерархические теги (`parent`, `summary`), нативное описание стриминга (`text/event-stream`, `application/jsonl` с `itemSchema`), HTTP-метод `QUERY`.

Если вы используете сторонние генераторы или плагины MkDocs, проверьте, какую версию они поддерживают: `3.1.0` поддерживается практически везде (включая `swagger-ui-express` 5.x), а для `3.2.0` иногда требуется последняя версия рендерера.

## Структура спецификации OpenAPI

Минимально достаточный документ `openapi.yaml` состоит из пяти блоков:

1. **`openapi` и `info`** — версия стандарта, название сервиса, версия API, краткое описание.
2. **`servers`** — базовые URL (локальный `http://localhost:3000`, продакшн/облачный `https://api.example.com`).
3. **`tags`** — логическая группировка эндпоинтов (`Auth`, `Orders`, `Restaurants` и т. д.).
4. **`paths`** — маршруты, HTTP-методы, параметры (`path`, `query`, `header`), тело запроса (`requestBody`) и все значимые ответы (`200/201`, `400`, `401`, `403`, `404`, `409`, `500`).
5. **`components`** — переиспользуемые `schemas` (DTO и модели ошибок), `securitySchemes` (например, `bearerAuth` для JWT) и `responses` (типовые 401/404, чтобы не дублировать их в каждом эндпоинте).

```yaml
components:
  securitySchemes:
    bearerAuth:
      type: http
      scheme: bearer
      bearerFormat: JWT
  schemas:
    ErrorResponse:
      type: object
      required: [code, message]
      properties:
        code:
          type: string
          example: VALIDATION_ERROR
        message:
          type: string
          example: Поле email обязательно для заполнения
```

Удобно описать общий формат ошибки (`ErrorResponse`) и добавить `example` к каждой схеме — тогда Swagger UI сразу подставляет валидный JSON в «Try it out».

## Подходы: Design-First vs Code-First

В Node.js + Express + TypeScript обычно выбирают один из четырёх вариантов (подробное сравнение code-first подходов с примерами — в статье [«Настраиваем автодокументирование для express-приложений»](https://blog.kantegory.me/express-autodoc)):

1. **Design-First (отдельный `openapi.yaml` или TypeSpec).** Спецификация пишется отдельно в YAML и лежит в репозитории сервиса; Express отдаёт её через `swagger-ui-express`.
   - *Плюсы:* чистый контроль над спецификацией, не засоряет код контроллеров, легко ревьюить.
   - *Минусы:* нужно не забывать обновлять YAML при изменении роутов.
   - *Пример:* [31_api_design_examle](https://github.com/kantegory/mentoring/tree/master/31_api_design_examle).
2. **Code-First через JSDoc (`swagger-jsdoc`).** Комментарии `@openapi` пишутся прямо над роутами Express, а `swagger-jsdoc` собирает из них итоговый OpenAPI-документ.
   - *Плюсы:* простота, универсальность (работает даже без TypeScript), не требует переписывать роутинг.
   - *Минусы:* много ручной работы с YAML в комментариях, нет проверки соответствия реальным типам кода.
   - *Пример:* [16_express_swagger_example](https://github.com/kantegory/mentoring/tree/master/16_express_swagger_example).
3. **Code-First через декораторы `routing-controllers` + `routing-controllers-openapi`.** Контроллеры описываются декораторами в стиле NestJS (`@JsonController`, `@Post`, `@OpenAPI`, `@ResponseSchema`), а схемы собираются из DTO на базе `class-validator`.
   - *Плюсы:* структурированный код, принудительная валидация входных данных, синтаксис близок к NestJS.
   - *Минусы:* у `routing-controllers-openapi` бывают проблемы с рантаймом `tsx` (требуется патч/форк); от «лёгкого» Express остаётся немного.
   - *Пример:* [29_express_swagger_routing_controllers_example](https://github.com/kantegory/mentoring/tree/master/29_express_swagger_routing_controllers_example).
4. **Code-First через `tsoa`.** Декораторы (`@Route`, `@Post`, `@Response`) + генерация OpenAPI-схем напрямую из TypeScript-интерфейсов и встроенная валидация.
   - *Плюсы:* единое решение для контроллеров, валидации и автодокументирования, синтаксис близок к NestJS, нет проблем с TypeScript-рантаймами.
   - *Минусы:* требует перевести роутинг на контроллеры `tsoa`.
   - *Пример:* [30_express_swagger_tsoa_example](https://github.com/kantegory/mentoring/tree/master/30_express_swagger_tsoa_example).

Для уже написанного проекта на «чистом» Express быстрее всего подключить **отдельный `openapi.yaml` + `swagger-ui-express`** или **`swagger-jsdoc`**. Если же готовы привести контроллеры к декораторам (или закладываете новый сервис на Express + TS) — оптимальный выбор для автодокументирования это **`tsoa`**.

## Подключение Swagger UI в Express

Пакет `swagger-ui-express` поднимает интерактивную страницу документации прямо внутри вашего Express-приложения (например, на `/api-docs`):

```bash
npm install swagger-ui-express yaml
npm install -D @types/swagger-ui-express
```

Также полезно отдавать саму сырую спецификацию по отдельному маршруту (`/openapi.yaml` или `/openapi.json`) — её сможет забирать API Gateway, Postman или генератор портала. Готовый пример кода на TypeScript приведён в [06-examples.md](./06-examples.md).

## Особенности документирования микросервисов

Когда сервисов несколько (например, `auth-service`, `catalog-service`, `booking-service`), возникает вопрос: одна общая схема или по схеме на сервис?

- **Каждый сервис хранит свою `openapi.yaml`** и отдаёт её на `/openapi.json` (и локальный `/api-docs`). Это соответствует принципу автономности микросервисов.
- **Единая точка входа для потребителя.** Чтобы фронтендеру или преподавателю не открывать пять разных портов, можно:
  - настроить в Swagger UI выпадающий список сервисов (`explorer: true` + `swaggerOptions.urls`) на уровне API Gateway / BFF;
  - или собирать объединённую спецификацию на этапе CI (например, через `@redocly/cli` или `openapi-merge-cli`) и публиковать в MkDocs.
- **Межсервисные и асинхронные контракты.** Если сервисы общаются через RabbitMQ или Kafka (ДЗ5), OpenAPI эти сообщения не описывает — он только про HTTP. Для очередей достаточно описать топики/очереди, ключи маршрутизации и JSON-формат сообщений в отдельном разделе MkDocs (при желании можно оформить их в стандарте **AsyncAPI**, который по синтаксису очень похож на OpenAPI).

## Проверка качества спецификации

Перед тем как сдавать работу или импортировать схему в Postman, прогоните её линтером — он сразу найдёт битые `$ref`, пропущенные описания и несоответствие стандарту:

```bash
npx @redocly/cli lint openapi.yaml
```

Если спецификация разбита на несколько файлов (`paths/`, `schemas/`), тот же инструмент умеет склеить их в один самодостаточный файл:

```bash
npx @redocly/cli bundle openapi.yaml -o dist/openapi.bundled.yaml
```
