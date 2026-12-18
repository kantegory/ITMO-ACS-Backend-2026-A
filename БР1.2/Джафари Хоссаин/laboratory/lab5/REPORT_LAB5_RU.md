# Отчёт по лабораторной работе № 5

**Тема** — настройка виртуальной машины с помощью Ansible

**Студент** — Джафари Хоссаин

**Группа** — БР1.2

## Цель работы

Автоматизировать установку системных пакетов, настройку окружения и запуск сервисов на виртуальной машине Ubuntu. Проверить результат по сводке Ansible и состоянию сервисов на целевой машине.

## Стенд

Управляющим узлом служит Ubuntu в WSL 2 на Windows. Целевой узел — виртуальная машина `backend-monitoring` под управлением Ubuntu 24.04.5 LTS в VirtualBox. Ansible подключается к ней по SSH от имени `deploy` с помощью ключа. На стороне Windows порт TCP 2222 перенаправляется на SSH-порт 22 гостевой системы. Для задач, требующих прав администратора, используется `become: true`.

## Конфигурация

| Файл | Назначение |
|---|---|
| [ansible.cfg](ansible.cfg) | Параметры выполнения Ansible |
| [inventory/hosts.yml](inventory/hosts.yml) | Адрес, порт и пользователь целевой машины |
| [group_vars/all.yml](group_vars/all.yml) | Список базовых пакетов и часовой пояс |
| [requirements.yml](requirements.yml) | Коллекция `community.general` для настройки часового пояса |
| [site.yml](site.yml) | Последовательный вызов ролей `base`, `docker` и `monitoring` |

Роль [base](roles/base/tasks/main.yml) обновляет индекс APT, обеспечивает наличие системных пакетов, задаёт часовой пояс `Europe/Moscow` и включает службу SSH. Роль [docker](roles/docker/tasks/main.yml) устанавливает Docker Engine и Compose, включает службу Docker и добавляет пользователя `deploy` в группу `docker`. Роль [monitoring](roles/monitoring/tasks/main.yml) копирует конфигурацию в `/opt/backend-monitoring`, создаёт сеть `fitness-network` при её отсутствии и запускает сервисы командой `docker compose up -d`.

## Ход работы

Команды выполнялись в Ubuntu WSL из каталога `ansible-lab`.

```bash
export ANSIBLE_CONFIG="$PWD/ansible.cfg"
ansible-playbook -i inventory/hosts.yml site.yml --syntax-check
ansible all -i inventory/hosts.yml -m ping
ansible-playbook -i inventory/hosts.yml site.yml --ask-become-pass
```

Проверка синтаксиса завершилась успешно. Модуль `ping` вернул `pong`, подтвердив возможность подключения к виртуальной машине и выполнения модуля Ansible. При запуске с `--ask-become-pass` пароль для повышения привилегий вводится в терминале. Первая попытка завершилась на этапе сбора фактов из-за неверного пароля sudo. После ввода правильного пароля playbook выполнился полностью.

## Результаты

```text
backend-monitoring : ok=12 changed=1 unreachable=0 failed=0 skipped=1 rescued=0 ignored=0
```

На уже настроенной машине обновился только индекс APT. Создание сети было пропущено, поскольку `fitness-network` уже существовала. Ошибок выполнения и недоступных узлов не было.

![Результат выполнения Ansible Playbook](screenshots/play-recap.png)

После выполнения я проверил состояние целевого узла по SSH.

| Проверка | Результат |
|---|---|
| Часовой пояс | `MSK` |
| Службы `ssh` и `docker` | Обе в состоянии `active` |
| Docker Compose | `2.40.3+ds1-0ubuntu1~24.04.1` |
| Запущенные сервисы Compose | `alloy`, `blackbox-exporter`, `cadvisor`, `grafana`, `loki`, `node-exporter`, `prometheus` |

## Вывод

Playbook применил заданную конфигурацию на Ubuntu в VirtualBox. Ansible завершил выполнение без ошибок, а проверка по SSH подтвердила работу системных служб и запуск семи сервисов Compose. При выполнении на уже настроенной машине существующая сеть была использована повторно, а параметры, соответствующие конфигурации, не изменились.
