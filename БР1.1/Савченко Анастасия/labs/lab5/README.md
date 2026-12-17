# ЛР5. Настройка конфигурации Ansible

Ansible настраивает чистую виртуальную машину с Ubuntu 24.04 и запускает на ней приложение для бронирования столиков из ЛР4: ставит пакеты, Docker, nginx, включает файрвол, копирует код и поднимает контейнеры.

## Структура

| Файл | Назначение |
|---|---|
| `ansible.cfg` | пользователь, ключ, путь к паролю vault |
| `inventory.ini` | адрес сервера |
| `site.yml` | главный плейбук, подключает роли |
| `group_vars/all/vars.yml` | переменные: пользователь, каталог приложения, пакеты |
| `group_vars/all/vault.yml` | пароль БД и JWT-секрет, зашифрованы `ansible-vault` |
| `roles/common` | обновление пакетов, базовые утилиты, часовой пояс, пользователь `deploy` |
| `roles/docker` | Docker и compose, зеркало Docker Hub, `deploy` в группе docker |
| `roles/nginx` | nginx как обратный прокси на api-gateway |
| `roles/firewall` | ufw: открыты только 22, 80 и 443 |
| `roles/app` | копирование кода из `../lab4`, файл `.env`, `docker compose up`, проверка `/health` |
| `roles/monitoring` | мониторинг из `../lab6` (добавлен в ЛР6) |

## Запуск

Ansible запускается из Ubuntu в WSL.

```bash
sudo apt install ansible
ansible-playbook site.yml
```

Проверка без изменений на сервере:

```bash
ansible-playbook site.yml --check --diff
```

Пароль от vault лежит в `~/.vault_pass_lab5` и в репозиторий не попадает. Посмотреть или изменить секреты:

```bash
ansible-vault edit group_vars/all/vault.yml
```

## Отчёт

[ЛР5_Савченко Анастасия_БР1.1.pdf](ЛР5_Савченко%20Анастасия_БР1.1.pdf)
