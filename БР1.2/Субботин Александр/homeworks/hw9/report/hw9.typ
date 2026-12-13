#import "../../../.report/template.typ": *
#show: report.with(title: "ДЗ9: Документирование веб-приложения")

= Задача

Задокументировать микросервисный сервис аренды недвижимости средствами Postman,
OpenAPI/Swagger и MkDocs.

Стек: OpenAPI 3.0.3, Swagger UI (в api-gateway и в MkDocs), Redocly CLI 2 (линтер),
Postman Collection v2.1 + newman 6, MkDocs 1.6 + Material 9.8, mkdocs-swagger-ui-tag,
GitHub Actions + GitHub Pages.

= Подход: документация из реальных ответов

Примеры в спецификации и коллекции не написаны вручную, а сняты с работающего стенда (кластер
ЛР7). Скрипт `scripts/capture.py` проходит полный пользовательский сценарий и ошибочные случаи,
сверяя каждый код ответа с ожидаемым:

#figure(
  table(
    columns: (auto, 1fr),
    align: left,
    table.header([*Шаг*], [*Запросы*]),
    [пользователи], [регистрация (201, 409 — email занят, 400), вход (200, 401), профиль (200, 401 без токена)],
    [объявления], [создание (200, 400 — пустые поля), поиск с фильтрами (200, 400), карточка (200, 404), изменение, мои объявления],
    [избранное], [добавить, список, удалить],
    [бронирования], [создать (200, 409 — даты заняты, 422 — некорректные даты), мои, моих объектов, смена статуса владельцем (403 — арендатором, 400 — неизвестный статус)],
    [отзывы], [422 до завершения бронирования, 200 после],
    [чаты], [создать (400 — с самим собой), сообщения],
  ),
  caption: [Сценарий `capture.py` — 41 запрос],
)

Из записанных ответов генерируются спецификации OpenAPI (`build_openapi.py`) и коллекция
Postman (`build_postman.py`), поэтому документация не расходится с кодом: при изменении API
достаточно перезапустить три скрипта.

*Найденные при документировании баги* (исправлены в коде сервисов и покрыты тестами):

- property-service принимал объявление с пустыми полями и нулевой ценой — добавлена валидация,
  ответ `400 invalid request: required fields: ...`;
- booking-service отдавал даты как `2027-03-10T00:00:00Z`, хотя принимает `2027-03-10`, —
  Redocly заметил несоответствие примера формату `date`; ответ приведён к формату запроса;
- property-service отдавал время заезда и выезда (колонки `TIME`) как `0000-01-01T14:00:00Z`
  вместо `14:00` — замечено в ответе Swagger UI; добавлено приведение к `HH:MM` и `pattern`
  в схеме.

Линтер ловит и обратное расхождение: когда в `/health` api-gateway добавилось поле `version`
(ДЗ8), Redocly сразу сообщил, что пример ответа не соответствует схеме `Health`, — схема
дополнена.

= OpenAPI / Swagger

== Спецификации

#figure(
  table(
    columns: (auto, auto, 1fr),
    align: (left, center, left),
    table.header([*Файл*], [*Операций*], [*Содержание*]),
    [`rental-api.yaml`], [23], [всё публичное API через api-gateway (`/api/v1/...`) — для клиентов],
    [`user-service.yaml`], [4], [регистрация, вход, профиль],
    [`property-service.yaml`], [9], [объявления, поиск, избранное],
    [`booking-service.yaml`], [6], [бронирования, статусы, отзывы],
    [`chat-service.yaml`], [4], [чаты и сообщения],
  ),
  caption: [Спецификации OpenAPI 3.0],
)

Общие соглашения в спецификациях:

- схема безопасности `BearerAuth` (JWT), публичные операции (регистрация, вход, поиск, карточка
  объекта, `/health`) помечены `security: []`;
- единый объект ошибки `Error` (`code`, `message`, `details`) для всех кодов 4xx/5xx;
- 24 схемы в `components/schemas` с `required`, `format` (`uuid`, `date`, `date-time`, `email`)
  и `enum` (тип жилья, статусы бронирования);
- у операций есть `operationId`, `tags`, описания параметров и примеры для каждого кода ответа;
- `servers`: docker compose (`http://localhost:8080`) и кластер (`https://rental.localtest.me`).

Фрагмент спецификации — смена статуса бронирования:

```yaml
UpdateBookingStatusRequest:
  type: object
  required: [status]
  properties:
    status:
      type: string
      enum: [approved, rejected, cancelled, completed]
      description: approved/rejected/completed — владелец, cancelled — арендатор или владелец
```

== Линтер

Спецификации проверяются Redocly CLI с рекомендуемым набором правил (`redocly.yaml`):

```
$ npx @redocly/cli@2 lint rental-api.yaml *-service.yaml --config redocly.yaml
validating rental-api.yaml...
rental-api.yaml: validated in 56ms
validating user-service.yaml...
user-service.yaml: validated in 7ms
validating property-service.yaml...
property-service.yaml: validated in 11ms
validating booking-service.yaml...
booking-service.yaml: validated in 8ms
validating chat-service.yaml...
chat-service.yaml: validated in 7ms
Woohoo! Your API descriptions are valid. 🎉
2 problems are explicitly ignored.
```

Отключено только правило `no-server-example.com` (серверы `localhost` и `*.localtest.me` —
намеренно локальные стенды), а у `/health` нет ответов 4xx — исключение записано в
`.redocly.lint-ignore.yaml`.

== Swagger UI в приложении

Сгенерированная спецификация встроена в api-gateway (`//go:embed openapi.yaml`): по адресу
`/openapi.yaml` отдаётся сам файл, по `/api-docs` — Swagger UI. Документация выкатывается
вместе с кодом и всегда соответствует запущенной версии.

#shot(image("img/hw9-swagger-ui.png"), [Swagger UI в api-gateway: `https://rental.localtest.me/api-docs`])

#shot(image("img/hw9-swagger-try.png"), [Swagger UI: выполнение запроса «Try it out» к кластеру])

= Postman

== Коллекция

#figure(
  table(
    columns: (auto, auto, auto, 1fr),
    align: (left, center, center, left),
    table.header([*Папка*], [*Запросов*], [*Examples*], [*Содержание*]),
    [Auth], [3], [7], [регистрация, вход (сохраняет токен), профиль],
    [Properties], [5], [9], [поиск с фильтрами, карточка, создание, изменение, мои объявления],
    [Favorites], [3], [3], [добавить, список, удалить],
    [Bookings], [6], [11], [создать, мои, моих объектов, смена статуса, отзыв],
    [E2E: бронирование], [7], [—], [сквозной сценарий: регистрация → вход → поиск → карточка → бронирование → чат],
    [Chats], [4], [4], [создать чат, отправить и получить сообщения],
  ),
  caption: [Структура коллекции `rental.postman_collection.json`],
)

- авторизация задана на уровне коллекции (`Bearer {{accessToken}}`), запросы её наследуют;
- Post-response скрипты проверяют код ответа и сохраняют `accessToken`, `propertyId`,
  `bookingId`, `chatId` в переменные коллекции;
- Pre-request скрипт регистрации генерирует уникальный email, поэтому коллекцию можно
  запускать повторно;
- окружения `local` (`http://localhost:8080`, docker compose) и `cloud`
  (`https://rental.localtest.me`, кластер);
- у запросов сохранены *Examples* — реальные успешные и ошибочные ответы стенда.

== Прогон через newman

```
$ npx newman run postman/rental.postman_collection.json -e postman/cloud.postman_environment.json
Сервис аренды недвижимости
❏ Auth
↳ Регистрация
  POST https://rental.localtest.me/api/v1/auth/register [201 Created, 450B, 121ms]
  ✓  статус 201
↳ Вход
  POST https://rental.localtest.me/api/v1/auth/login [200 OK, 402B, 75ms]
  ✓  статус 200
  ✓  есть access_token
↳ Профиль
  GET https://rental.localtest.me/api/v1/users/me [200 OK, 445B, 4ms]
  ✓  статус 200
...
                     executed  failed
iterations                  1       0
requests                   28       0
test-scripts               26       0
prerequest-scripts          4       0
assertions                 32       0
total run duration: 767ms
average response time: 16ms [min: 1ms, max: 121ms, s.d.: 27ms]
```

Тот же прогон выполняется в CI (ДЗ8) против пробного деплоя в kind — коллекция работает как
набор API-тестов.

= MkDocs

Сайт документации собран на MkDocs с темой Material (русский интерфейс, поиск на русском
и английском, светлая и тёмная темы):

#figure(
  table(
    columns: (auto, 1fr),
    align: left,
    table.header([*Раздел*], [*Содержание*]),
    [Обзор], [назначение сервиса, состав, ссылки на все артефакты],
    [Архитектура], [схема сервисов и протоколов (Mermaid), диаграмма последовательности бронирования],
    [Базы данных], [ER-диаграммы четырёх баз (database-per-service), перечисления],
    [Очереди и события], [обменник `booking_events`, формат событий, обработка в property-service],
    [API], [встроенный Swagger UI по `rental-api.yaml`, описание коллекции Postman],
    [Эксплуатация], [локальный запуск, Kubernetes и CI/CD, мониторинг, нагрузочное тестирование],
  ),
  caption: [Структура сайта],
)

Диаграммы описаны текстом (Mermaid) прямо в Markdown и хранятся в git вместе с кодом.
Сборка проверяется в строгом режиме: `mkdocs build --strict` падает на битых ссылках и
отсутствующих страницах.

#shot(image("img/hw9-mkdocs-index.png"), [MkDocs: главная страница])

#shot(image("img/hw9-mkdocs-architecture.png"), [MkDocs: архитектура (диаграммы Mermaid)])

#shot(image("img/hw9-mkdocs-api.png"), [MkDocs: страница API со встроенным Swagger UI])

= Публикация

Workflow `.github/workflows/docs.yml` при изменении документации:

+ проверяет спецификации Redocly;
+ собирает сайт `mkdocs build --strict`;
+ публикует его на GitHub Pages (`actions/upload-pages-artifact` + `actions/deploy-pages`).

На pull request выполняются только проверки, без публикации.

= Вывод

API сервиса аренды описано спецификациями OpenAPI 3.0 (общая для api-gateway и по одной на
сервис), которые проходят линтер и отображаются в Swagger UI прямо в приложении. Коллекция
Postman с окружениями, скриптами и примерами используется и как документация, и как
автотесты (newman, 28 запросов без ошибок). Сайт на MkDocs объединяет архитектуру, базы данных,
события, API и эксплуатацию. Примеры сняты с работающего стенда, поэтому документация
соответствует коду; в процессе найдены и исправлены три бага сервиса.
