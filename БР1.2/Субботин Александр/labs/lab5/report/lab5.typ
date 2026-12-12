#import "../../../.report/template.typ": *
#show: report.with(title: "ЛР5: Настройка конфигурации Ansible (сервис аренды недвижимости)")

= Задача

- разработать и настроить конфигурацию Ansible для автоматизации процесса настройки виртуальных машин;
- написать Ansible-плейбуки для автоматической установки системных пакетов, настройки окружения
  и запуска сервисов.

Автоматизируется подготовка сервера, которая в ЛР4 выполнялась shell-скриптом `bootstrap.sh`
и ручными командами: от чистой ВМ до работающего сервиса аренды недвижимости (5 Go-микросервисов,
PostgreSQL, RabbitMQ) за nginx с мониторингом из ЛР6.

Стек: Ansible 15 (ansible-core 2.22), коллекции `community.general`, `community.docker`,
`ansible.posix`, ansible-vault, ansible-lint 26.

= Ход работы

== Стенд

Как рекомендовано в задании, плейбуки отрабатывались на локальной ВМ: Lima (виртуализация macOS
Virtualization.framework) с образом Debian 12, 4 vCPU, 4 ГБ RAM, 20 ГБ диска, без общих с хостом
каталогов — то есть «чистый сервер». Порт 80 ВМ проброшен на `localhost:18080`. Тот же плейбук
применим к реальному серверу из ЛР4 через отдельный инвентарь.

```bash
limactl start --name=ansible-lab --cpus=4 --memory=4 --mount-none \
  --set '.portForwards=[{"guestPort":80,"hostPort":18080}]' template://debian-12
./scripts/lima-inventory.sh      # порт SSH и ключ Lima → inventories/local/hosts.yml
```

== Структура проекта

```
lab5/
├── ansible.cfg                 # инвентарь по умолчанию, vault, pipelining, свой known_hosts
├── site.yml                    # плейбук: роли с тегами
├── requirements.yml            # коллекции
├── inventories/
│   ├── local/hosts.yml         # ВМ Lima (генерируется скриптом)
│   └── production/hosts.yml    # VPS из ЛР4: домен, HTTPS, «безопасный» режим
├── group_vars/all/
│   ├── main.yml                # все переменные ролей
│   ├── vault.yml               # секреты, зашифрованы ansible-vault (AES256)
│   └── vault.example.yml       # шаблон секретов
├── roles/{common,users,docker,firewall,nginx,app}/
│   ├── tasks/ handlers/ templates/ defaults/
└── scripts/lima-inventory.sh
```

== Роли

#figure(
  table(
    columns: (auto, 1fr, auto),
    align: left,
    table.header([*Роль*], [*Что делает*], [*Модули*]),
    [`common`], [кэш и обновление apt, базовые пакеты, часовой пояс, swap-файл (только если swap нет), `vm.swappiness`], [`apt`, `timezone`, `mount`, `sysctl`],
    [`users`], [пользователь `deploy`, SSH-ключи, sudoers только на `nginx -t` и reload, проверка синтаксиса `visudo -cf`], [`user`, `authorized_key`, `template`],
    [`docker`], [ключ и репозиторий Docker (архитектура amd64/arm64 из фактов), Docker Engine + compose plugin, ротация логов в `daemon.json`, `deploy` в группе docker], [`get_url`, `apt_repository`, `apt`, `copy`, `service`],
    [`firewall`], [ufw: входящие запрещены, разрешены 22/80/443; порт 9100 node-exporter — только с bridge-интерфейса `br-rental` docker-сети приложения], [`community.general.ufw`],
    [`nginx`], [сниппеты и шаблоны сайта берутся из `deploy/nginx` ЛР4 (одна конфигурация на скрипты и Ansible), сервер по умолчанию, при `nginx_certbot` — сертификат Let's Encrypt], [`apt`, `copy`, `file`, `command`],
    [`app`], [rsync проекта в `/opt/rental`, `.env` из шаблона с секретами из vault (права 600), `docker compose up` c ожиданием healthcheck'ов, проверка `/health` через nginx], [`synchronize`, `template`, `docker_compose_v2`, `uri`],
  ),
  caption: [Роли плейбука],
)

Все параметры ролей вынесены в `group_vars/all/main.yml`, поэтому для другого сервера меняется
только инвентарь. Для VPS из ЛР4, где рядом работает VPN, в инвентаре включён «безопасный» режим:

```yaml
vps:
  ansible_host: 13.143.182.131
  nginx_server_names: ["rental.zzisst.space", "13.143.182.131"]
  nginx_certbot: true
  firewall_manage_defaults: false   # не менять политики ufw чужих сервисов
  docker_manage_daemon_json: false  # не перезапускать docker с контейнерами VPN
  common_upgrade_packages: false
```

== Секреты: ansible-vault

Пароли БД и брокера, JWT-секрет и пароль Grafana лежат в `group_vars/all/vault.yml`,
зашифрованном ansible-vault (`$ANSIBLE_VAULT;1.1;AES256`). Пароль хранилища — в `.vault_pass`,
который не попадает в git; в репозитории — шаблон `vault.example.yml`. В шаблоне `.env`
значения подставляются из переменных `vault_*`:

```yaml
app_env:
  POSTGRES_PASSWORD: "{{ vault_postgres_password }}"
  JWT_SECRET: "{{ vault_jwt_secret }}"
  GRAFANA_ADMIN_PASSWORD: "{{ vault_grafana_admin_password }}"
```

== Идемпотентность

Требование к конфигурации — повторный запуск ничего не меняет. Для этого:

- `command`-задачи имеют `creates:` или `changed_when: false` (проверка swap, выпуск сертификата);
- swap создаётся в блоке `when`, только если `swapon --show` пуст;
- конфиги пишутся модулями `copy`/`template` целиком (а не правкой по месту), поэтому их состояние
  однозначно; изначально `default_server` добавлялся отдельной задачей `replace`, и файл
  «мигал» между двумя состояниями при каждом прогоне — это было исправлено;
- rsync запускается с `--no-owner --no-group`, а владелец выставляется отдельной задачей:
  иначе rsync под sudo каждый раз возвращал бы uid с машины-источника;
- изменения конфигов nginx применяются хендлером, а `meta: flush_handlers` в конце роли
  гарантирует, что роль `app` проверяет приложение уже через новый конфиг.

Отдельно найдена и исправлена ошибка исключений rsync: шаблоны `*/service` и `docs/` без
ведущего `/` совпадают с концом любого пути и вырезали исходники `src/service` и пакеты
`docs` сервисов. Исключения якорены к корню проекта: `/*/service`, `/docs/`.

== Запуск и результаты

Проверка синтаксиса и линтер (профиль `production` — самый строгий):

```
$ ansible-lint site.yml
Passed: 0 failure(s), 0 warning(s) in 11 files processed of 11 encountered.
Last profile that met the validation criteria was 'production'.
```

Первый прогон на только что созданной ВМ (4 мин 31 с, основное время — сборка Go-образов в ВМ):

```
PLAY RECAP
lima-ansible-lab : ok=42 changed=31 unreachable=0 failed=0 skipped=5

TASKS RECAP
app : Сборка и запуск (docker compose)      207.16s
docker : Docker Engine и плагин compose      17.81s
common : Обновить пакеты                     14.26s
common : Установить базовые пакеты            8.97s
nginx : Установить nginx                      5.34s
...
TASK [app : Результат]
ok: [lima-ansible-lab] => msg: {"service":"api-gateway","status":"ok"}
```

Повторный прогон и прогон в режиме проверки — изменений нет:

```
$ ansible-playbook site.yml
lima-ansible-lab : ok=36 changed=0 unreachable=0 failed=0 skipped=9

$ ansible-playbook site.yml --check --diff
lima-ansible-lab : ok=36 changed=0 unreachable=0 failed=0 skipped=9
```

== Состояние ВМ после плейбука

```
== ОС:          Debian GNU/Linux 12 (bookworm) aarch64, Europe/Moscow
== swap:        /swapfile file 2G
== deploy:      uid=1000(deploy) groups=1001(deploy),994(docker)
                deploy ALL=(root) NOPASSWD: /usr/sbin/nginx -t, /usr/bin/systemctl reload nginx
== docker:      Docker version 29.10.2, Docker Compose version v5.8.1
                daemon.json: {"log-driver": "json-file", "log-opts": {"max-file": "3", "max-size": "10m"}}
== ufw:         Status: active; Default: deny (incoming), allow (outgoing)
                22/tcp, 80/tcp, 443/tcp ALLOW IN Anywhere
                9100/tcp on br-rental ALLOW IN Anywhere   # node-exporter <- prometheus
== nginx:       nginx/1.22.1, sites-enabled: rental, configuration file test is successful
== приложение:  14 контейнеров Up, все с healthcheck — healthy; .env -rw------- deploy deploy
== через nginx: GET /health -> {"service":"api-gateway","status":"ok"}
                GET /api/v1/properties -> 200
```

#shot(image("../docs/lab5-grafana-vm.png"), [Дашборд Grafana из ЛР6 на ВМ, настроенной Ansible: все 9 проверок доступны (красные отметки в начале — время запуска сервисов)])

= Вывод

Настройка сервера, которая в ЛР4 выполнялась shell-скриптами, описана декларативно в виде шести
ролей Ansible: системные пакеты и swap, пользователь деплоя, Docker, firewall, nginx и запуск
приложения с мониторингом. Секреты хранятся в зашифрованном ansible-vault, параметры —
в переменных групп, поэтому один плейбук обслуживает и локальную ВМ, и реальный сервер с
особыми ограничениями. Плейбук проверен на чистой ВМ Debian 12: первый прогон поднимает
работающий сервис, повторный и `--check` не вносят изменений, ansible-lint проходит
на самом строгом профиле.
