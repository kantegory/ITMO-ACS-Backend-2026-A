#set page(
  paper: "a4",
  margin: (top: 2cm, bottom: 2cm, left: 3cm, right: 1.5cm),
)

#set text(
  font: ("Times New Roman", "Liberation Serif"),
  size: 14pt,
  lang: "ru",
)

#set par(justify: true)

#show heading: it => {
  set text(size: 14pt)
  it
  v(0.5cm)
}

#show raw.where(block: true): set text(size: 10pt)

#align(center)[
  #text(weight: "bold")[
    САНКТ-ПЕТЕРБУРГСКИЙ НАЦИОНАЛЬНЫЙ\
    ИССЛЕДОВАТЕЛЬСКИЙ УНИВЕРСИТЕТ ИТМО
  ]
]

#v(4cm)

#align(center)[
  #text(size: 18pt)[*Дисциплина:* Бэк-энд разработка]
  #v(0.5cm)
  #text(size: 18pt)[Отчет]
  #v(0.5cm)
  #text(size: 18pt)[Лабораторная работа №5]
]

#v(3cm)

#align(right)[
  Выполнил:
  #v(0.3cm)
  Малахов Алексей Витальевич
  #v(0.3cm)
  Группа К3439
  #v(0.8cm)
  Проверил:\
  Добряков Д. И.
]

#v(1fr)

#align(center)[
  Санкт-Петербург

  2026 г.
]

#pagebreak()

= Задача

Разработать конфигурацию Ansible для автоматической настройки виртуальной машины: установка системных пакетов, настройка окружения и запуск сервисов.

= Ход работы

== Структура

В ЛР4 и ДЗ6 сервер настраивался вручную. Здесь те же шаги оформлены в плейбук, который из чистой Ubuntu 24.04 поднимает сервер с приложением. Для проверки VPS был переустановлен.

```
lab5/
├── ansible.cfg
├── inventory/hosts.yml
├── group_vars/all/main.yml     # переменные
├── group_vars/all/vault.yml    # секреты (ansible-vault)
├── site.yml
└── roles/
    ├── common/       # пакеты, часовой пояс, swap
    ├── security/     # SSH только по ключу, ufw
    ├── docker/       # Docker Engine + compose plugin
    ├── deploy_user/  # пользователь для GitHub Actions
    ├── app/          # .env, docker-compose.yml, запуск контейнеров
    └── nginx/        # reverse proxy + Let's Encrypt
```

#figure(
  image("img/roles.png", width: 100%),
  caption: [Порядок ролей],
)

Inventory и плейбук:

```yaml
# inventory/hosts.yml
all:
  children:
    app_servers:
      hosts:
        vps:
          ansible_host: 48.102.171.97
          ansible_user: root

# site.yml
- name: Настройка сервера и развёртывание приложения
  hosts: app_servers
  become: true
  roles: [common, security, docker, deploy_user, app, nginx]
  post_tasks:
    - name: Проверка, что приложение отвечает снаружи
      ansible.builtin.uri:
        url: "https://{{ app_domain }}/health"
      register: health
      retries: 12
      delay: 5
      until: health.status == 200
      delegate_to: localhost
```

== Роли

*common* — apt-пакеты, часовой пояс, swap 2 ГБ. Swap создаётся, только если файла нет или он другого размера:

```yaml
- name: Проверить, есть ли swap-файл нужного размера
  ansible.builtin.stat:
    path: /swapfile
  register: swapfile

- name: Создать swap-файл
  when: not swapfile.stat.exists or swapfile.stat.size != swap_size_mb * 1024 * 1024
  block: ...
```

*security* — ключи администраторов, запрет входа по паролю (конфиг проверяется `sshd -t` перед записью), ufw с открытыми 22, 80, 443:

```yaml
- name: SSH только по ключу
  ansible.builtin.copy:
    dest: /etc/ssh/sshd_config.d/00-hardening.conf
    content: |
      PasswordAuthentication no
      KbdInteractiveAuthentication no
      PermitRootLogin prohibit-password
    validate: sshd -t -f %s
  notify: Reload ssh
```

*docker* — официальный репозиторий Docker и пакеты `docker-ce`, `docker-compose-plugin`.

*deploy_user* — пользователь `deploy` в группе `docker` с ключом GitHub Actions из ДЗ6.

*app* — копирует `docker-compose.yml` из ДЗ6 (Ansible и CI используют один файл), пишет секреты в `.env` и запускает контейнеры. Секреты хранятся в `vault.yml`, зашифрованном `ansible-vault`. Используется `blockinfile`, чтобы не затирать строку `IMAGE_TAG`, которую дописывает CI:

```yaml
- name: Секреты приложения в .env
  ansible.builtin.blockinfile:
    path: "{{ app_dir }}/.env"
    create: true
    mode: "0600"
    block: |
      POSTGRES_PASSWORD={{ vault_postgres_password }}
      RABBITMQ_PASSWORD={{ vault_rabbitmq_password }}
      JWT_SECRET_KEY={{ vault_jwt_secret_key }}
      SERVICE_TOKEN={{ vault_service_token }}
      ...
  no_log: true

- name: Запустить контейнеры
  ansible.builtin.command: docker compose up -d --remove-orphans
  args:
    chdir: "{{ app_dir }}"
  become_user: "{{ deploy_user }}"
  register: compose_up
  changed_when: compose_up.stderr is search('Started|Created|Recreated|Pulled')
```

*nginx* — конфиг из шаблона `rental.conf.j2`. Если сертификата ещё нет, nginx поднимается только на 80 порту и отдаёт `/.well-known/acme-challenge`, затем `certbot certonly --webroot` выпускает сертификат и шаблон перерисовывается с блоком 443 и редиректом:

```yaml
- name: certbot certonly --webroot
  ansible.builtin.command: >-
    certbot certonly --webroot -w /var/www/certbot
    -d {{ app_domain }} --agree-tos --register-unsafely-without-email --non-interactive
  args:
    creates: "/etc/letsencrypt/live/{{ app_domain }}/fullchain.pem"
```

== Запуск

Перед первым запуском на сервер добавлен только SSH-ключ root, остальное делает плейбук:

```bash
ansible all -m ping --private-key ~/.ssh/<ключ>
ansible-playbook site.yml --private-key ~/.ssh/<ключ>
```

Первый запуск на чистом сервере прошёл все роли, но упал на перезагрузке nginx: в nginx 1.24 из Ubuntu нет директивы `http2 on`. В шаблоне заменено на `listen 443 ssl http2`, после этого плейбук отработал полностью.

#figure(
  image("img/first.png", width: 85%),
  caption: [Первый запуск на чистом сервере],
)

Повторный запуск ничего не меняет — плейбук идемпотентный. Этот запуск сделан уже после деплоя через GitHub Actions из ДЗ6, то есть Ansible и CI друг другу не мешают:

#figure(
  image("img/idem.png", width: 85%),
  caption: [Повторный запуск: changed=0],
)

#figure(
  image("img/server.png", width: 85%),
  caption: [Состояние сервера после плейбука],
)

= Вывод

Настройка сервера из ЛР4 и ДЗ6 полностью описана в Ansible: пакеты, swap, SSH, firewall, Docker, пользователь для CI, приложение и nginx с HTTPS. Плейбук поднимает сервер из чистой Ubuntu одной командой, секреты хранятся в ansible-vault, повторный запуск даёт `changed=0`.
