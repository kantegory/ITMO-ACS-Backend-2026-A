# ЛР5 — настройка ВМ с Ansible

## Цель

Ansible настраивает Ubuntu ВМ: базовые пакеты и параметры ОС, Docker/Compose, Nginx, UFW, Fail2ban и права проекта. Конфигурация этой работы рассчитана на локальный запуск Ansible внутри целевой ВМ.

> `inventory/hosts.yml` — отдельный inventory для удалённого сервера. Для учебной ВМ используйте только `inventory/vm-local.yml`, чтобы случайно не применить playbook к серверу.

## Окружение, на котором проверяется работа

- Ubuntu 26.04.1 LTS, x86_64, VirtualBox;
- пользователь `allah`, `sudo` доступен;
- Ansible Core 2.20.1;
- Docker Engine 29.1.3 и Compose 2.40.3 установлены пакетами Ubuntu;
- SSH доступен на порту 22.

Версии выше описывают проверенную учебную ВМ, а не обязательные требования для любого запуска.

## Инвентарь и переменные

`inventory/vm-local.yml` подключает Ansible к локальной машине:

```yaml
all:
  children:
    production:
      hosts:
        vm:
          ansible_connection: local
          ansible_user: allah
          ansible_python_interpreter: /usr/bin/python3
          server_hostname: ubuntu2604
```

Основные настройки находятся в `group_vars/all.yml`: пользователь приложения, каталог проекта, порт Nginx, SSH, UFW и Fail2ban. Проверяйте переменные перед применением:

```bash
cd /opt/myproject/project
ansible-inventory -i inventory/vm-local.yml --host vm
```

В `playbooks/setup.yml` переменные `group_vars/all.yml` подключаются явно через `vars_files`.

## `.env` и исходный код

- Рабочий `.env` создаётся и заполняется владельцем проекта отдельно в `project/.env`.
- Ansible не копирует `.env.example`, не генерирует и не выводит секреты.
- Рекомендуемые владелец и права файла: `allah:allah`, `0600`.
- Ansible использует существующий checkout `/opt/myproject/project` и не делает `git pull`.
- Роль `app` клонирует репозиторий только в пустой каталог. Непустой каталог без `.git` приводит к явной ошибке, а не к перезаписи содержимого.

## Порядок настройки

```bash
cd /opt/myproject/project

# Проверить inventory и синтаксис
ansible-inventory -i inventory/vm-local.yml --list
ansible-playbook -i inventory/vm-local.yml playbooks/setup.yml --syntax-check

# Предварительный просмотр изменений
ansible-playbook -i inventory/vm-local.yml playbooks/setup.yml --check --diff

# Применить настройки
ansible-playbook -i inventory/vm-local.yml playbooks/setup.yml
```

Check-mode не может полностью моделировать установку пакетов и запуск ещё не установленных сервисов. Ошибка systemd в check-mode для отсутствующего сервиса сама по себе не означает ошибку реального запуска.

Playbook настраивает SSH на порт 22 и сохраняет парольную аутентификацию включённой для учебной ВМ. UFW должен разрешать SSH до включения firewall. При изменении SSH-параметров заранее проверьте доступ через консоль ВМ.

## Проверка после применения

```bash
systemctl is-active docker nginx fail2ban
docker --version
docker compose version
sudo ufw status verbose
id allah
ls -l /opt/myproject/project/.env
ls -l /opt/myproject/project/scripts/healthcheck.sh
```

Ожидается:

- Docker, Nginx и Fail2ban активны;
- UFW разрешает настроенные порты SSH и приложения;
- `allah` включён в группу `docker`;
- `.env` имеет права `0600` и владельца `allah`;
- `healthcheck.sh` исполняемый.

После добавления в группу `docker` нужно открыть новую SSH-сессию. Добавление в группу даёт широкие привилегии, близкие к root, поэтому делайте это осознанно.

## Запуск приложения

```bash
cd /opt/myproject/project
docker compose config
docker compose up -d
docker compose ps
./scripts/healthcheck.sh
```

На текущей конфигурации gateway проброшен на `127.0.0.1:8010`, а Nginx настроен на внешний порт `82` с upstream `127.0.0.1:8010`. Grafana, Prometheus и Loki опубликованы только на loopback ВМ. Для доступа к Grafana с компьютера используйте SSH-туннель, например:

```powershell
ssh -L 3000:127.0.0.1:3000 -p 22 allah@192.168.31.250
```

Затем откройте `http://localhost:3000`. Пароль Grafana берётся из `.env`; не публикуйте его.

## Что приложить к отчёту

1. Схему и структуру Ansible-проекта.
2. Inventory ВМ и основные переменные без секретов.
3. Успешный полный вывод `ansible-playbook` и итоговый recap.
4. Проверки Docker, Compose, Nginx, UFW и Fail2ban.
5. `docker compose ps` и успешный healthcheck приложения.
6. Скриншот приложения через Nginx.

Не указывайте в отчёте содержимое `.env`, пароли, токены и приватные ключи. Не описывайте как выполненное то, что не было реально проверено.

## Известные ограничения

- Локальный inventory применяется только на ВМ; удалённый `hosts.yml` не должен использоваться для этой проверки.
- Изменения Ansible-файлов сначала нужно доставить на ВМ (например, commit/push и pull), затем проверять там.
- Ansible не запускает Compose автоматически: приложение запускается отдельными командами выше.
- Порт 82 в UFW не создаёт проброс портов VirtualBox/маршрутизатора. Внешний доступ требует отдельной сетевой настройки.
- Предупреждения deprecation в Ansible 2.20 не блокируют playbook, но их следует учитывать при обновлении Ansible.

## Известные ошибки конфигурации, выявленные при проверке ВМ

- В актуальной ВМ роли Ansible ранее показывали defaults (`deploy`, `/opt/app`, пустые списки), потому что `group_vars/all.yml` не загружался для локального inventory как ожидалось. В `playbooks/setup.yml` добавлена явная загрузка `vars_files`; проверяйте итоговый вывод задач и значения переменных, а не только inventory.
- Docker Compose установлен и работает, но пользователь может не иметь доступа к `/var/run/docker.sock` до добавления в группу `docker` и повторного SSH-входа. Для диагностики допустим `sudo docker ...`; не выдавайте это за проверку доступа обычного пользователя.
- Check-mode способен завершиться ошибкой при запуске сервиса, пакет которого только планируется установить. Оценивайте конкретную задачу и подтверждайте итог реальным запуском.
- Полный playbook на данной ВМ выполнялся успешно (`failed=0`); это подтверждает конфигурацию ОС, но не запуск приложения и не healthcheck микросервисов.
