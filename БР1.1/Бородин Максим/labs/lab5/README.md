# ЛР5 — Настройка ВМ с помощью Ansible
**Бородин Максим, БР1.1**

Вынес настройку из [ЛР4](../lab4) в [плейбук](playbook.yml). Для запуска нужна чистая ВМ с Ubuntu 24.04, пользователь `ubuntu` с sudo и доступ по SSH.

- [packages](roles/packages/tasks/main.yml) ставит пакеты.
- [docker](roles/docker/tasks/main.yml) запускает Docker и добавляет пользователя в группу.
- [app](roles/app/tasks/main.yml) скачивает проект, создаёт `.env` и запускает [скрипт из ДЗ6](../../homeworks/hw6/scripts/deploy.sh).
- [nginx](roles/nginx/tasks/main.yml) подключает конфиг ЛР4. Перед перезагрузкой выполняется `nginx -t`.

## Запуск

```bash
cp inventory.example.ini inventory.ini
# В inventory.ini указываю IP ВМ. Ключ добавляю в ssh-agent.
ansible-playbook --syntax-check playbook.yml
ansible booking -m ping
ansible-playbook playbook.yml
ansible-playbook playbook.yml
```

При первом подключении сверяю отпечаток SSH-ключа ВМ. Файл с паролями создаётся один раз в `/opt/restaurant-booking/.env`. Версия хранится в `current.sha`. Если SHA тот же и сервисы доступны, сборка пропускается.

## Проверка

В конце плейбука идёт запрос к `/restaurants` через Nginx. Для второго запуска с тем же коммитом ожидаю `changed=0` и `failed=0`. Снаружи проверяю `curl -i http://<IP>/restaurants`.

Для остановки на ВМ выполняю `cd '/opt/restaurant-booking/repo/БР1.1/Бородин Максим/labs/lab2' && docker compose -p booking down`.

Локально прошли `--syntax-check` и `--list-tasks`. Проверку двух запусков на чистой ВМ ещё нужно провести.
