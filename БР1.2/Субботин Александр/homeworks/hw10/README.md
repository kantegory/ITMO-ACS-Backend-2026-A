# ДЗ10: сценарии нагрузочного тестирования (k6)

```
k6/
├── rental.js        # сценарий: setup (владелец + 30 объектов + 20 арендаторов) и смесь действий
└── lib/
    ├── config.js    # профили нагрузки и SLO (thresholds)
    └── api.js       # обёртки над API с тегами kind (read/write/auth) и name (маршрут)
results/             # итоговые JSON (handleSummary) и вывод прогонов
```

## Смесь трафика

| Действие | Доля | Тип |
|---|---|---|
| поиск объектов с фильтрами `GET /properties` | 40% | read |
| карточка объекта `GET /properties/{id}` | 25% | read |
| мои бронирования `GET /bookings` | 10% | read |
| бронирование `POST /bookings` (200, 409 — даты заняты) | 12% | write |
| избранное `POST /favorites/{id}` | 8% | write |
| вход `POST /auth/login` | 5% | auth |

## Профили

| Профиль | Исполнитель | Нагрузка | Цель |
|---|---|---|---|
| `smoke` | constant-vus | 2 VU, 30 с | сценарий работает, базовые задержки |
| `load` | ramping-arrival-rate | разгон до 50 RPS, 3 мин плато | ожидаемый пик |
| `stress` | ramping-arrival-rate | ступени 100 → 300 RPS по минуте | предел системы |
| `spike` | ramping-arrival-rate | 10 → 300 RPS за 10 с, 1 мин, спад | реакция на всплеск, автоскейлинг |

## SLO (thresholds)

| Метрика | Цель |
|---|---|
| доля ошибок `http_req_failed` | < 1% |
| чтение p95 / p99 | < 200 / 500 мс |
| запись p95 / p99 | < 400 / 800 мс |
| вход p95 / p99 (bcrypt) | < 500 / 1000 мс |
| успешные проверки `checks` | > 99% |

При нарушении SLO k6 завершается с кодом 99, поэтому сценарий можно ставить в CI (в ДЗ8 smoke
гоняется против пробного деплоя в kind).

## Запуск

```bash
cd k6
k6 run -e PROFILE=smoke -e BASE_URL=https://rental.localtest.me rental.js   # кластер ЛР7
k6 run -e PROFILE=load  -e BASE_URL=http://localhost:8080 rental.js         # docker compose
```

Прогоны против кластера с анализом в Grafana и автоскейлингом — ЛР8 (`labs/lab8`).
