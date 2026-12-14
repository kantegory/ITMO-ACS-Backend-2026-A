# Локальный запуск

## Docker Compose (ЛР4, ЛР6)

```bash
cd "БР1.1/Субботин Александр/labs/lab4-5"
cp .env.example .env         # на Docker Desktop добавить docker-compose.local.yaml в COMPOSE_FILE
docker compose up -d --build
```

| Что | Адрес |
|---|---|
| API | http://localhost:8080/api/v1/properties |
| Swagger UI | http://localhost:8080/api-docs |
| Grafana | http://localhost:3000/grafana/ |
| Mailpit (письма алертов) | http://localhost:8025 |

## Настройка сервера через Ansible (ЛР5)

```bash
cd "БР1.2/Субботин Александр/labs/lab5"
./scripts/lima-inventory.sh        # для локальной ВМ Lima
ansible-playbook site.yml          # Docker, ufw, nginx, деплой приложения
```
