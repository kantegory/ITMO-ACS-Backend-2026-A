# ДЗ10. Нагрузочные сценарии Job Search API

Сценарии k6 используют три операции:

| Операция | Маршрут | Load, запросов/с | p95, мс | p99, мс |
| --- | --- | ---: | ---: | ---: |
| Чтение | `GET /v1/vacancies` | 10 | < 250 | < 500 |
| Запись | `POST /v1/resumes` | 1 | < 350 | < 700 |
| Авторизация | `POST /v1/auth/login` | 1 | < 500 | < 900 |

Чтение моделирует основной поток поиска вакансий (около 83% нагрузки). Измеряются отдельно запись резюме с Bearer JWT и вход с проверкой пароля. Учебная цель — менее 1% функциональных ошибок по каждой операции и отсутствие пропущенных итераций. Ошибкой считается неожиданный HTTP-статус или некорректное тело ответа. В Smoke ожидаются ноль ошибок. Это рабочие SLO для испытаний.

- **Smoke.** По три запроса на операцию, всего девять.
- **Load.** Постоянная подача 12 запросов/с в течение 30 секунд (*constant arrival rate*).
- **Stress.** Первые 10 секунд на 12 запросах/с, затем линейный рост до 24 и 36 за два интервала по 15 секунд и снижение до 12 за 10 секунд (*ramping arrival rate*). Весь профиль занимает 50 секунд.

В `setup()` создаются тестовые работодатель, соискатель, компания и активная удалённая вакансия. Запросы подготовки не входят в метрики нагрузки. Запись создаёт резюме, поэтому прогонять сценарии следует на отдельной тестовой БД.

## Запустить на Ubuntu-сервере с Docker Compose

Из каталога ДЗ10:

```bash
export TEST_DB_PASSWORD="$(openssl rand -hex 24)"
export TEST_JWT_SECRET="$(openssl rand -hex 32)"
docker compose -f compose.test.yml up -d --build --wait db api
docker compose -f compose.test.yml run --rm k6 run /test/jobsearch.k6.js
docker compose -f compose.test.yml run --rm -e PROFILE=load k6 run /test/jobsearch.k6.js
docker compose -f compose.test.yml run --rm -e PROFILE=stress k6 inspect --include-system-env-vars /test/jobsearch.k6.js
```

Compose выделяет отдельную сеть и базу. Порты API и PostgreSQL не публикуются на хосте. После проверки временный стенд можно убрать командой `docker compose -f compose.test.yml down --volumes`. Она удаляет данные тестовой БД.

Для полного прогона Stress заменить `inspect --include-system-env-vars` на `run` в последней команде. По умолчанию профиль — Smoke.

## Переиспользовать в ЛР8

На машине с k6 указать внешний адрес тестового API Kubernetes. Пути в скрипте ожидают префикс `/v1` в `BASE_URL`.

```bash
BASE_URL='http://test-api.example/v1' PROFILE=load \
  SUMMARY_PATH=load-before.json k6 run jobsearch.k6.js
```

Для сравнения до и после настройки HPA используйте одинаковые профиль, сценарии и исходное наполнение базы. `RATE_MULTIPLIER` умножает интенсивность сценариев Load и Stress на заданное целое число. Например, `RATE_MULTIPLIER=2` даёт 24 запроса/с в Load. В сводке RPS вычисляется по числу запросов нагрузки за окно профиля.

`LOAD_DURATION_SECONDS` задаёт длительность Load в секундах. По умолчанию сохраняется 30 секунд. В ЛР8 используется более длинное окно, чтобы HPA успел отреагировать.
