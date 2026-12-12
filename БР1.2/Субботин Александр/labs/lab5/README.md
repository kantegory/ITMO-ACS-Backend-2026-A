# ЛР5: настройка серверов с помощью Ansible

Плейбук `site.yml` приводит чистую ВМ Debian 12 / Ubuntu к состоянию «сервер сервиса аренды»:
системные пакеты, пользователь для деплоя, Docker, firewall, nginx (обратный прокси) и запуск
приложения с мониторингом из ЛР4/ЛР6 (`БР1.1/Субботин Александр/labs/lab4-5`).

| Роль | Что делает |
|---|---|
| `common` | apt update/upgrade, базовые пакеты, часовой пояс, swap, `vm.swappiness` |
| `users` | пользователь `deploy`, SSH-ключи, sudo только на `nginx -t` / reload (проверка `visudo`) |
| `docker` | репозиторий Docker, Engine + compose plugin, ротация логов (`daemon.json`), группа docker |
| `firewall` | ufw: deny incoming, 22/80/443, порт 9100 только с bridge `br-rental` |
| `nginx` | сниппеты и сайт из `deploy/nginx` ЛР4, сервер по умолчанию, опционально Let's Encrypt |
| `app` | rsync проекта в `/opt/rental`, `.env` из шаблона (секреты из vault), `docker compose up --wait`, проверка `/health` |

## Запуск на локальной ВМ (Lima)

```bash
limactl start --name=ansible-lab --cpus=4 --memory=4 --mount-none \
  --set '.portForwards=[{"guestPort":80,"hostPort":18080}]' template://debian-12
./scripts/lima-inventory.sh                 # inventories/local/hosts.yml
echo '<пароль vault>' > .vault_pass         # или ansible-vault create group_vars/all/vault.yml
ansible-playbook site.yml                   # первый прогон: ~4.5 мин
ansible-playbook site.yml                   # повторный: changed=0
ansible-playbook site.yml --check --diff    # dry-run
curl http://localhost:18080/health
```

Реальный сервер — `inventories/production/hosts.yml` (там же «безопасный» режим для общей ВМ:
без `apt upgrade`, без перезапуска docker и без смены политик ufw).

Проверка качества: `ansible-lint` — профиль `production`, 0 замечаний.
