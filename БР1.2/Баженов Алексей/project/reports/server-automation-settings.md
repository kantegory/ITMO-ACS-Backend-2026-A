# Автоматизация настройки сервера (Ansible)

Всё про Ansible-конфигурацию проекта: зачем, как устроена, как запускать, что
проверять и какие ошибки встречались.

Материал собран из реальных прогонов на учебной ВМ и на сервере.

---

## 1. Зачем это нужно

Ручная настройка сервера — это 20 команд, которые легко забыть или перепутать.
Со временем серверы, настроенные руками, расходятся (**configuration drift**).

Ansible решает это декларативно: описываешь **желаемое состояние** («nginx
установлен», «пользователь существует», «правило UFW разрешает 22»), а не
последовательность команд.

| Подход | Что делает | Пример |
|---|---|---|
| Imperative | выполнить команды по порядку | bash-скрипт |
| **Declarative** | привести систему к состоянию | **Ansible** |
| Immutable | не чинить сервер, а заменить его | Docker, Kubernetes |

Ключевое свойство Ansible — **идемпотентность**: повторный запуск ничего не
меняет. Первый прогон даёт `changed`, второй — `ok`.

Ansible работает **без агента**: подключается по SSH, копирует модуль на Python,
выполняет, удаляет.

---

## 2. Структура конфигурации

```
project/
├── ansible.cfg
├── inventory/
│   ├── hosts.yml          # удалённый сервер
│   └── vm-local.yml       # локальная ВМ (ansible_connection: local)
├── group_vars/all.yml     # переменные для всех хостов
├── playbooks/
│   ├── setup.yml          # полная настройка
│   ├── quick-setup.yml    # только docker + nginx
│   ├── deploy.yml         # git pull + compose up
│   ├── update.yml         # apt upgrade
│   └── healthcheck.yml    # проверка контейнеров
├── roles/
│   ├── common/            # ОС, пакеты, пользователь, каталог
│   ├── security/          # sshd, UFW, fail2ban
│   ├── docker/            # Docker CE + compose plugin
│   ├── nginx/             # reverse proxy
│   └── app/               # git checkout проекта
├── Makefile
├── bootstrap.sh
├── requirements.yml
└── test.sh
```

---

## 3. Ключевые понятия

| Понятие | Что это |
|---|---|
| **Inventory** | список хостов и параметров подключения |
| **Playbook** | сценарий: какие роли применить к каким хостам |
| **Role** | переиспользуемый блок задач |
| **Handler** | задача, запускаемая по `notify`, один раз в конце play |
| **Template** | Jinja2-шаблон конфига |
| **`become`** | выполнение через sudo |
| **`--check`** | dry-run |
| **`--diff`** | показывать diff изменяемых файлов |
| **`--tags`** | запустить только часть задач |

Структура роли:

```
roles/nginx/
├── tasks/main.yml        # что делать
├── defaults/main.yml     # переменные по умолчанию
├── handlers/main.yml     # перезапуск по событию
└── templates/
    ├── nginx.conf.j2
    └── app.conf.j2
```

Приоритет переменных: `defaults` < `group_vars` < `host_vars`. Поэтому
`group_vars/all.yml` переопределяет значения из `defaults`.

---

## 4. Inventory

### 4.1 Удалённый сервер (`hosts.yml`)

```yaml
all:
  children:
    production:
      hosts:
        app-server:
          ansible_host: 82.179.250.71
          ansible_port: 22
          ansible_user: allah
          ansible_python_interpreter: /usr/bin/python3
          server_hostname: restaurant-booking-server
          public_ip: 82.179.250.71
  vars:
    ansible_ssh_common_args: '-o StrictHostKeyChecking=no'
```

### 4.2 Локальная ВМ (`vm-local.yml`)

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

`ansible_connection: local` — Ansible выполняет модули прямо на текущей машине,
без SSH.

> **Важно:** `Makefile` по умолчанию использует `hosts.yml`. Для локальной ВМ
> всегда указывай `-i inventory/vm-local.yml` явно, иначе `make ping` пойдёт
> на удалённый сервер и выдаст `No route to host`.

Проверка inventory:

```bash
ansible-inventory -i inventory/vm-local.yml --host vm
ansible-inventory -i inventory/hosts.yml --list
```

---

## 5. Переменные (`group_vars/all.yml`)

Всё, что должно легко меняться, вынесено сюда: роли не содержат захардкоженных
значений.

```yaml
app_user: allah
app_group: allah
app_dir: /opt/myproject/project
app_repo: "https://github.com/Nillkiga/ITMO-ACS-Backend-2026-project.git"
app_branch: main

docker_packages: [docker-ce, docker-ce-cli, containerd.io, docker-buildx-plugin, docker-compose-plugin]
docker_users: ["{{ app_user }}"]

nginx_port: 82
nginx_backend_port: 8010
nginx_upstreams:
  - name: backend
    servers: ["127.0.0.1:8010"]

ssh_port: 22
ssh_permit_root_login: "no"
ufw_rules:
  - { port: 22, proto: tcp, rule: allow }
  - { port: 80, proto: tcp, rule: allow }
  - { port: 443, proto: tcp, rule: allow }
  - { port: "{{ nginx_port }}", proto: tcp, rule: allow }
```

---

## 6. Плейбук `setup.yml`

```yaml
- name: Setup production server for microservices application
  hosts: production
  vars_files:
    - ../group_vars/all.yml
  become: true
  gather_facts: true

  roles:
    - { role: common,   tags: [common, base] }
    - { role: security, tags: [security] }
    - { role: docker,   tags: [docker] }
    - { role: nginx,    tags: [nginx, web] }
    - { role: app,      tags: [app, application] }
```

`vars_files` подключает переменные явно — так надёжнее, если `group_vars` не
подхватился автоматически.

Порядок ролей важен: `docker` до `nginx`, `security` после установки пакетов.

---

## 7. Что делает каждая роль

### 7.1 common

- `timezone: Europe/Moscow`, `locale_gen: en_US.UTF-8`;
- `apt upgrade: dist` + autoremove/autoclean;
- установка `common_packages` (git, curl, ufw, fail2ban, htop, net-tools...);
- создание группы и пользователя `allah` (в группе `sudo`);
- создание `app_dir` с владельцем `allah:allah`, режим `0755`;
- `hostname` и `/etc/hosts` через `lineinfile` (идемпотентно);
- sysctl: `vm.swappiness=10`, `net.core.somaxconn=1024`, `fs.file-max=2097152`;
- факт `reboot_required` для условного перезапуска в `setup.yml`.

### 7.2 security

- установка `ufw`, `fail2ban`;
- backup `sshd_config`, затем `lineinfile` с `validate: '/usr/sbin/sshd -t -f %s'`:

```yaml
loop:
  - { regexp: '^#?Port ',                  line: 'Port {{ ssh_port }}' }
  - { regexp: '^#?PermitRootLogin ',       line: 'PermitRootLogin no' }
  - { regexp: '^#?PasswordAuthentication ',line: 'PasswordAuthentication yes' }
  - { regexp: '^#?PubkeyAuthentication ',  line: 'PubkeyAuthentication yes' }
  - { regexp: '^#?MaxAuthTries ',          line: 'MaxAuthTries 3' }
  - { regexp: '^#?X11Forwarding ',         line: 'X11Forwarding no' }
  - { regexp: '^#?PermitEmptyPasswords ',  line: 'PermitEmptyPasswords no' }
```

- UFW: `default deny incoming / allow outgoing`, правила из `ufw_rules`, `enabled`;
- fail2ban: `jail.local` из шаблона (sshd + nginx jails).

> `validate` — критично: битый `sshd_config` не будет записан, и сервер не
> потеряет SSH.

### 7.3 docker

- проверка `docker --version` (если стоит — установка пропускается);
- удаление старых `docker.io`, `containerd`, `runc`;
- GPG-ключ и репозиторий Docker;
- установка `docker-ce`, `docker-ce-cli`, `containerd.io`, `buildx`, `compose-plugin`;
- `systemd: state: started, enabled: yes`;
- добавление `allah` в группу `docker`;
- `/etc/docker/daemon.json` с ротацией логов:

```json
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" },
  "storage-driver": "overlay2"
}
```

Без ротации логи контейнеров забивают диск.

### 7.4 nginx

- установка, запуск, удаление `sites-enabled/default`;
- `nginx.conf.j2` (глобальные настройки, gzip, security headers);
- `app.conf.j2` (upstream на `127.0.0.1:8010`, `listen 82`);
- `validate: 'nginx -t -c %s'` + handler `Reload Nginx`;
- logrotate на 14 дней.

### 7.5 app

- проверка, что `app_dir` — git checkout (`.git`);
- если каталог непустой и без `.git` — **отказ** с понятной ошибкой;
- `git clone` только в пустой каталог;
- `chmod +x` скриптам, каталог `logs/`, ownership рекурсивно;
- **`.env` не создаётся и не перезаписывается** — только сообщение об этом.

---

## 8. Порядок запуска

### 8.1 Удалённый сервер

```bash
cd /opt/myproject/project

# проверка подключения
ansible all -i inventory/hosts.yml -m ping

# dry-run
ansible-playbook -i inventory/hosts.yml playbooks/setup.yml --check --diff

# применение
ansible-playbook -i inventory/hosts.yml playbooks/setup.yml

# повторный запуск — доказательство идемпотентности (changed=0)
ansible-playbook -i inventory/hosts.yml playbooks/setup.yml
```

### 8.2 Локальная ВМ

```bash
cd /opt/myproject/project
ansible-inventory -i inventory/vm-local.yml --host vm
ansible-playbook -i inventory/vm-local.yml playbooks/setup.yml --syntax-check
ansible-playbook -i inventory/vm-local.yml playbooks/setup.yml --check --diff
ansible-playbook -i inventory/vm-local.yml playbooks/setup.yml
```

Ожидаемый финал:

```
PLAY RECAP
vm : ok=42 changed=0 unreachable=0 failed=0 skipped=3 rescued=0 ignored=0
```

### 8.3 Через Makefile

```bash
make help
make ping
make check
make setup
make deploy
make update
make setup-docker       # только роль docker
make setup-nginx
make setup-security
```

### 8.4 Первый запуск (bootstrap)

```bash
./bootstrap.sh
```

Проверяет наличие Ansible, ставит коллекции, проверяет SSH, предлагает запустить
`setup.yml`.

---

## 9. Установка зависимостей Ansible

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
ansible-galaxy collection install -r requirements.yml
```

Коллекции: `community.general`, `community.docker`, `ansible.posix`.

---

## 10. Проверка после настройки

```bash
systemctl is-active docker nginx fail2ban
docker --version
docker compose version
sudo ufw status verbose
id
getent group docker
```

Если `allah` только что добавлен в группу `docker` — нужна **новая SSH-сессия**,
иначе `docker ps` даст `permission denied`.

Ожидаемые правила UFW:

```
22/tcp   ALLOW
80/tcp   ALLOW
443/tcp  ALLOW
82/tcp   ALLOW
```

---

## 11. Проверка синтаксиса без применения

```bash
./test.sh
```

Скрипт делает `--syntax-check` для всех плейбуков и `ansible-inventory --list`.

Или вручную:

```bash
ansible-playbook -i inventory/vm-local.yml playbooks/setup.yml --syntax-check
ansible-playbook -i inventory/vm-local.yml playbooks/setup.yml --list-tasks
```

---

## 12. Проблемы и решения

### 12.1 Роли применяют `deploy` / `/opt/app`

**Причина:** `group_vars/all.yml` не подхватился.
**Решение:** явный `vars_files: [../group_vars/all.yml]` в плейбуке.

### 12.2 `make ping` → `No route to host`

**Причина:** Makefile использует `hosts.yml` (удалённый сервер), а ВМ локальная.
**Решение:** для ВМ запускай с `-i inventory/vm-local.yml`.

### 12.3 `docker: permission denied`

**Причина:** пользователь добавлен в группу `docker`, но сессия старая.
**Решение:** выйти и зайти по SSH заново; проверить `id` и `getent group docker`.

### 12.4 `.env` пропал после деплоя

**Причина:** `.env` нет в Git, `git reset --hard` его не вернёт.
**Решение:** хранить `.env` на сервере отдельно, права `600`, Ansible его не
трогает.

### 12.5 `ansible-playbook: command not found`

**Причина:** нет venv.
**Решение:** `python3 -m venv .venv && source .venv/bin/activate`.

### 12.6 Clone падает на непустом каталоге

**Причина:** защита в роли `app`.
**Решение:** очистить каталог или сделать git checkout вручную.

### 12.7 `curl http://localhost:82` → 502

**Причина:** nginx отвечает, но upstream недоступен или сломан блок `/docs`.
**Решение:**

```bash
docker compose ps gateway
docker compose logs --tail=100 gateway
curl -i http://127.0.0.1:8010/health
sudo nginx -t
```

Успешный healthcheck контейнеров **не доказывает** работу reverse proxy — это
отдельная проверка.

### 12.8 `--check --diff` не показывает реального результата

Check-mode не симулирует установку пакетов и запуск сервисов. Успешный dry-run
не заменяет реальный прогон.

### 12.9 `--start-at-task` пропускает подготовительные роли

Не используй его как обычный способ запуска — результат будет вводящим в
заблуждение.

---

## 13. Что приложить к отчёту

1. Дерево проекта Ansible.
2. `ansible-inventory -i inventory/vm-local.yml --host vm`.
3. `--syntax-check` и `--check --diff`.
4. Полный прогон `setup.yml` с `failed=0`.
5. **Повторный** прогон с `changed=0` — доказательство идемпотентности.
6. `systemctl is-active docker nginx fail2ban`, `ufw status verbose`.
7. `docker compose ps` и `./scripts/healthcheck.sh`.
8. Проверка приложения через nginx (или честное описание ограничения с 502).

---

## См. также

- [Архитектура приложения и сервисы](architecture-and-services.md)
- [Мониторинг и логи](monitoring-and-logs.md)
- [CI/CD и автодеплой](ci-cd-autodeploy.md)
