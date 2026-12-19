# Архитектура и база данных

HTTP-запросы обрабатывает Go-приложение с Gin. Данные хранятся в PostgreSQL 16. На учебном сервере внешние запросы проходят через Nginx к контейнеру API. JWT подписывается внутри API. Вакансии, резюме и отклики обрабатываются синхронно по HTTP и SQL.

```mermaid
flowchart LR
    Client["Клиент / Postman"] -->|"HTTP и Bearer JWT"| Proxy["Nginx · учебный сервер"]
    Proxy -->|"HTTP :8080"| API["Job Search API · Go / Gin"]
    API -->|"SQL :5432"| DB[("PostgreSQL 16")]
    Browser["Браузер · портал"] -->|"Чтение спецификации"| Docs["MkDocs / Swagger UI"]
```

## Основные связи

```mermaid
erDiagram
    users ||--o| companies : owns
    users ||--o{ resumes : writes
    users ||--o{ applications : submits
    companies ||--o{ vacancies : posts
    vacancies ||--o{ applications : receives
    resumes ||--o{ applications : accompanies
    industries o|--o{ companies : classifies
    industries o|--o{ vacancies : classifies
    currencies ||--o{ vacancies : prices
    resumes ||--o{ resume_skills : lists
    skills ||--o{ resume_skills : links
    vacancies ||--o{ vacancy_skills : lists
    skills ||--o{ vacancy_skills : links
```

Идентификаторы основных объектов — UUID. Таблицы `resume_skills` и `vacancy_skills` связывают резюме и вакансии со справочником навыков. Для пары «вакансия — соискатель» действует уникальность отклика. Статусы откликов — `pending`, `accepted` и `rejected`. SQL-миграции встроены в сборку API и выполняются при запуске.
