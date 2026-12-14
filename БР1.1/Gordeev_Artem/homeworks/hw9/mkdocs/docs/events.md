# События и очереди сообщений (Apache Kafka)

Для слабосвязанных уведомлений о доменных событиях в **UnhappyJob** используется **Apache Kafka** (библиотека `github.com/segmentio/kafka-go`).

## Топики и участники

| Топик | Продюсер | Потребитель (Group ID) | События |
| :--- | :--- | :--- | :--- |
| `user-events` | `auth-service` | `notification-service` (`notification-service-group`) | `UserRegistered` |
| `job-events` | `job-service` | `notification-service` (`notification-service-group`) | `ApplicationSubmitted`, `ApplicationStatusChanged` |

```mermaid
flowchart LR
    Auth["auth-service"] -->|"UserRegistered<br/>key: user_id"| T1[["Топик user-events"]]
    Job["job-service"] -->|"ApplicationSubmitted (key: job_id)<br/>ApplicationStatusChanged (key: app_id)"| T2[["Топик job-events"]]
    T1 --> Notify["notification-service<br/>(notification-service-group)"]
    T2 --> Notify
```

## Форматы сообщений

Публикация событий выполняется асинхронно в горутинах (`go kafka.Publish...(...)`), чтобы задержка брокера не блокировала ответ клиенту.

=== "UserRegistered"
    Публикуется после успешной регистрации нового пользователя (`POST /v1/auth/register`).

    - **Топик:** `user-events`
    - **Ключ сообщения:** `user_id`

    ```json
    {
      "event_type": "UserRegistered",
      "user_id": "550e8400-e29b-41d4-a716-446655440000",
      "email": "seeker@example.com",
      "role": "job_seeker",
      "timestamp": "2026-12-14T18:30:00Z"
    }
    ```

=== "ApplicationSubmitted"
    Публикуется при отклике соискателя на вакансию (`POST /v1/jobs/:id/apply`).

    - **Топик:** `job-events`
    - **Ключ сообщения:** `job_id`

    ```json
    {
      "event_type": "ApplicationSubmitted",
      "job_id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
      "resume_id": "11111111-2222-3333-4444-555555555555",
      "employer_id": "99999999-8888-7777-6666-555555555555",
      "timestamp": "2026-12-14T18:35:00Z"
    }
    ```

=== "ApplicationStatusChanged"
    Публикуется при изменении статуса отклика работодателем (`PATCH /v1/applications/:id/status`).

    - **Топик:** `job-events`
    - **Ключ сообщения:** `application_id`

    ```json
    {
      "event_type": "ApplicationStatusChanged",
      "application_id": "f0e1d2c3-b4a5-6789-0123-456789abcdef",
      "status": "interview",
      "job_seeker_id": "550e8400-e29b-41d4-a716-446655440000",
      "timestamp": "2026-12-14T18:40:00Z"
    }
    ```

## Потребитель `notification-service`

Сервис `notification-service` запускает по одной горутине чтения (`consumeTopic`) на каждый топик в группе `notification-service-group`, декодирует JSON по полю `event_type` и формирует уведомления (приветственное письмо соискателю/работодателю, оповещение о новом отклике или смене статуса).

Одновременно сервис поднимает HTTP-сервер проверки работоспособности на порту `8085` (`HEALTH_PORT`):

- `GET /health` выполняет TCP dial-проверку доступности `KAFKA_BROKER` с таймаутом 2 секунды;
- при успешном соединении возвращает `200 OK` (`{"status":"ok","kafka":"up"}`), при недоступности брокера — `503 Service Unavailable` (`{"status":"error","kafka":"down"}`).

!!! note "Конфигурация брокера в локальной и продакшен-среде"
    - Локально (`docker-compose.yml`): `wurstmeister/kafka` + `wurstmeister/zookeeper`, `KAFKA_CREATE_TOPICS: "user-events:1:1,job-events:1:1"`, адрес `kafka:9092`.
    - В HomeLab (`docker-01`): `apache/kafka:4.4.0` в режиме **KRaft** (без ZooKeeper), 3 партиции по умолчанию (`KAFKA_NUM_PARTITIONS: "3"`), адрес `10.173.1.10:9092`.
