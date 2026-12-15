# Базы данных

Система использует паттерн **Database-per-Service**: каждый доменный микросервис владеет собственной базой данных PostgreSQL 15, а таблицы и индексы создаются автоматически при старте через `GORM AutoMigrate`.

## Схемы данных по сервисам

### 1. `auth_db` (`auth-service`)

Таблица `users`:

| Поле | Тип (GORM / PostgreSQL) | Ограничения | Описание |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY`, `default: gen_random_uuid()` | Уникальный идентификатор пользователя |
| `email` | `text` | `UNIQUE INDEX`, `NOT NULL` | Электронная почта пользователя |
| `password_hash` | `text` | `NOT NULL` | Хэш пароля (`bcrypt`) |
| `role` | `text` | `NOT NULL` | Роль: `job_seeker`, `employer`, `admin` |
| `created_at` | `timestamp` | — | Время создания записи |
| `updated_at` | `timestamp` | — | Время последнего обновления |

### 2. `profile_db` (`profile-service`)

=== "companies"
    | Поле | Тип | Ограничения | Описание |
    | :--- | :--- | :--- | :--- |
    | `id` | `uuid` | `PRIMARY KEY`, `default: gen_random_uuid()` | Идентификатор компании |
    | `name` | `text` | `NOT NULL` | Название компании |
    | `description` | `text` | — | Описание деятельности |
    | `website` | `text` | — | Сайт компании |
    | `created_at` | `timestamp` | — | Время создания |
    | `updated_at` | `timestamp` | — | Время обновления |

=== "job_seekers"
    | Поле | Тип | Ограничения | Описание |
    | :--- | :--- | :--- | :--- |
    | `user_id` | `uuid` | `PRIMARY KEY` | Идентификатор пользователя из `auth_db` |
    | `first_name` | `text` | `NOT NULL` | Имя соискателя |
    | `last_name` | `text` | `NOT NULL` | Фамилия соискателя |
    | `phone` | `text` | — | Контактный телефон |

=== "employers"
    | Поле | Тип | Ограничения | Описание |
    | :--- | :--- | :--- | :--- |
    | `user_id` | `uuid` | `PRIMARY KEY` | Идентификатор пользователя из `auth_db` |
    | `company_id` | `uuid` | `INDEX`, nullable | Ссылка на `companies.id` |
    | `first_name` | `text` | `NOT NULL` | Имя представителя |
    | `last_name` | `text` | `NOT NULL` | Фамилия представителя |
    | `position` | `text` | — | Должность |

### 3. `resume_db` (`resume-service`)

=== "resumes"
    | Поле | Тип | Ограничения | Описание |
    | :--- | :--- | :--- | :--- |
    | `id` | `uuid` | `PRIMARY KEY`, `default: gen_random_uuid()` | Идентификатор резюме |
    | `job_seeker_id` | `uuid` | `NOT NULL`, `INDEX` | Владелец резюме (`user_id`) |
    | `title` | `text` | `NOT NULL` | Желаемая должность |
    | `summary` | `text` | — | Сопроводительная информация о себе |
    | `salary_expectation` | `float8` | — | Ожидаемая заработная плата |
    | `is_active` | `boolean` | `default: true` | Признак активности резюме |
    | `created_at` / `updated_at` | `timestamp` | — | Метки времени |

=== "skills"
    | Поле | Тип | Ограничения | Описание |
    | :--- | :--- | :--- | :--- |
    | `id` | `uuid` | `PRIMARY KEY`, `default: gen_random_uuid()` | Идентификатор навыка |
    | `resume_id` | `uuid` | `NOT NULL`, `INDEX`, `ON DELETE CASCADE` | Внешний ключ на `resumes.id` |
    | `name` | `text` | `NOT NULL` | Название навыка |

=== "educations"
    | Поле | Тип | Ограничения | Описание |
    | :--- | :--- | :--- | :--- |
    | `id` | `uuid` | `PRIMARY KEY`, `default: gen_random_uuid()` | Идентификатор записи об образовании |
    | `resume_id` | `uuid` | `NOT NULL`, `INDEX`, `ON DELETE CASCADE` | Внешний ключ на `resumes.id` |
    | `institution` | `text` | `NOT NULL` | Учебное заведение |
    | `degree` | `text` | `NOT NULL` | Степень / специальность |
    | `start_date` | `timestamp` | — | Дата начала обучения |
    | `end_date` | `timestamp` | nullable | Дата окончания |

=== "experiences"
    | Поле | Тип | Ограничения | Описание |
    | :--- | :--- | :--- | :--- |
    | `id` | `uuid` | `PRIMARY KEY`, `default: gen_random_uuid()` | Идентификатор места работы |
    | `resume_id` | `uuid` | `NOT NULL`, `INDEX`, `ON DELETE CASCADE` | Внешний ключ на `resumes.id` |
    | `company_name` | `text` | `NOT NULL` | Название работодателя |
    | `position` | `text` | `NOT NULL` | Должность |
    | `description` | `text` | — | Обязанности и достижения |
    | `start_date` | `timestamp` | — | Дата начала работы |
    | `end_date` | `timestamp` | nullable | Дата увольнения |

### 4. `job_db` (`job-service`)

=== "industries"
    | Поле | Тип | Ограничения | Описание |
    | :--- | :--- | :--- | :--- |
    | `id` | `serial` | `PRIMARY KEY`, `autoIncrement` | Числовой ID отрасли |
    | `name` | `text` | `NOT NULL`, `UNIQUE INDEX` | Название отрасли (при старте сидируются: `ИТ`, `Финансы`, `Здравоохранение`, `Образование`, `Производство`) |

=== "jobs"
    | Поле | Тип | Ограничения | Описание |
    | :--- | :--- | :--- | :--- |
    | `id` | `uuid` | `PRIMARY KEY`, `default: gen_random_uuid()` | Идентификатор вакансии |
    | `employer_id` | `uuid` | `NOT NULL` | ID работодателя (`user_id`) |
    | `company_id` | `uuid` | `NOT NULL`, `INDEX` | ID компании |
    | `industry_id` | `uint` | `NOT NULL`, `INDEX` | Внешний ключ на `industries.id` |
    | `title` | `text` | `NOT NULL` | Заголовок вакансии |
    | `description` | `text` | `NOT NULL` | Описание вакансии |
    | `requirements` | `text` | `NOT NULL` | Требования к кандидату |
    | `salary_min` / `salary_max` | `float8` | — | Зарплатная вилка |
    | `currency` | `text` | `default: 'RUB'` | Валюта |
    | `experience` | `text` | `NOT NULL` | Опыт: `no_experience`, `between_1_and_3`, `between_3_and_6`, `more_than_6` |
    | `status` | `text` | `NOT NULL`, `default: 'active'` | Статус: `draft`, `active`, `closed`, `archived` |
    | `created_at` / `updated_at` | `timestamp` | — | Метки времени |

=== "job_applications"
    | Поле | Тип | Ограничения | Описание |
    | :--- | :--- | :--- | :--- |
    | `id` | `uuid` | `PRIMARY KEY`, `default: gen_random_uuid()` | Идентификатор отклика |
    | `job_id` | `uuid` | `NOT NULL`, `UNIQUE INDEX idx_job_jobseeker` | Внешний ключ на `jobs.id` (`ON DELETE CASCADE`) |
    | `job_seeker_id` | `uuid` | `NOT NULL`, `UNIQUE INDEX idx_job_jobseeker` | Соискатель (уникально в паре с `job_id`) |
    | `resume_id` | `uuid` | `NOT NULL` | Прикреплённое резюме |
    | `cover_letter` | `text` | — | Сопроводительное письмо |
    | `status` | `text` | `NOT NULL`, `default: 'sent'` | Статус: `sent`, `viewed`, `rejected`, `interview`, `hired` |
    | `created_at` / `updated_at` | `timestamp` | — | Метки времени |

## PostgreSQL и PgBouncer в продакшене (HomeLab)

В отличие от локального `docker-compose.yml`, где подняты четыре отдельных контейнера `postgres:15-alpine`, в облачной среде **HomeLab** все четыре базы (`auth_db`, `profile_db`, `resume_db`, `job_db`) размещены на едином управляемом экземпляре **PostgreSQL 15** на ВМ `docker-01` (`10.173.1.10`) с разграничением прав по ролям (`auth_user`, `profile_user`, `resume_user`, `job_user`).

```mermaid
flowchart LR
    Pods["Поды в k3s (10.173.1.20)"] -->|"TCP :6432<br/>scram-sha-256"| PgBouncer["managed-pgbouncer<br/>edoburu/pgbouncer:v1.26.1-p0"]
    PgBouncer -->|"pool_mode = session<br/>default_pool_size = 25"| PG["managed-postgres<br/>postgres:15-alpine :5432"]
    PG --> Exporter["postgres-exporter :9187"]
    PG --> Backup["pg-backup (@daily)"]
```

Основные параметры пулера **PgBouncer** (`10.173.1.10:6432`):

- `pool_mode = session` — совместимость с prepared statements драйвера `pgx/v5` и GORM без отключения протокола расширенных запросов;
- `auth_type = scram-sha-256` с динамической проверкой через `auth_query` к `pg_shadow`;
- `max_client_conn = 200`, `default_pool_size = 25`, `reserve_pool_size = 5`;
- ежедневное резервное копирование всех четырёх БД контейнером `prodrigestivill/postgres-backup-local` (хранение 7 дней / 2 недели / 1 месяц).
