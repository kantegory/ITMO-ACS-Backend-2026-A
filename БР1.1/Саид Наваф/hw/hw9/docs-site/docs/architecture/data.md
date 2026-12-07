# Хранение данных

Данные хранятся в PostgreSQL. В кластере база работает как StatefulSet `postgres` с томом на 1 ГиБ. Схема создаётся миграциями при запуске приложения, начальные данные (десять категорий) добавляет `002_seed.sql`.

```mermaid
erDiagram
    USERS ||--o| APPLICANTS : "user_id"
    USERS ||--o| EMPLOYERS : "user_id"
    APPLICANTS ||--o{ RESUMES : "applicant_id"
    RESUMES ||--o{ WORK_EXPERIENCE : "resume_id"
    EMPLOYERS ||--o{ VACANCIES : "employer_id"
    CATEGORIES ||--o{ VACANCIES : "category_id"
    VACANCIES ||--o{ APPLICATIONS : "vacancy_id"
    RESUMES ||--o{ APPLICATIONS : "resume_id"
```

| Таблица | Назначение | Важные поля и ограничения |
|---|---|---|
| `users` | учётные записи | `email` уникален, `role` только `applicant` или `employer`, `password_hash` |
| `applicants` | профиль соискателя | `user_id` уникален |
| `employers` | профиль работодателя | `user_id` уникален, `company_name` обязателен |
| `categories` | справочник категорий | `slug` уникален |
| `resumes` | резюме | `desired_position` обязательна, `is_active` |
| `work_experience` | опыт работы по резюме | в API не используется (маршрутов нет) |
| `vacancies` | вакансии | `title` и `description` обязательны, `is_active`, вилка зарплаты |
| `applications` | отклики | `status` из `pending`, `reviewed`, `accepted`, `rejected`; пара `(vacancy_id, resume_id)` уникальна |

## Важные особенности

!!! info "Идентификаторы профилей и пользователей"
    В вакансиях поле `employer_id`, а в резюме поле `applicant_id` содержат идентификаторы профилей из таблиц `employers` и `applicants`, а не идентификатор пользователя. Профиль создаётся автоматически при первой вакансии или первом резюме.

!!! info "Повторный отклик"
    Из-за ограничения уникальности пары `(vacancy_id, resume_id)` повторный отклик не создаёт новую запись: существующая обновляется (статус снова `pending`, дата отклика обновляется), см. [Ошибки и заглушки](../api/errors.md).

Том PostgreSQL привязан к узлу кластера (хранилище `local-path`), поэтому узел с базой нельзя выводить из работы. Репликации базы нет.
