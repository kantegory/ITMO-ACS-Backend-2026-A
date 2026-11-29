# ЛР5: настройка сервера с помощью Ansible

Плейбук `site.yml` из чистой Ubuntu 24.04 поднимает всё, что в ЛР4 и ДЗ6
делалось руками: пакеты, swap, SSH только по ключу, ufw, Docker, пользователь
для CI, приложение (образы из GHCR) и nginx с HTTPS.

## Структура

```
lab5/
├── ansible.cfg
├── inventory/hosts.yml          # сервер 48.102.171.97
├── group_vars/all/
│   ├── main.yml                 # переменные
│   └── vault.yml                # секреты приложения (ansible-vault)
├── site.yml                     # главный плейбук
└── roles/
    ├── common/                  # apt-пакеты, часовой пояс, swap 2 ГБ
    ├── security/                # ключи root, sshd без паролей, ufw 22/80/443
    ├── docker/                  # репозиторий Docker, docker-ce, compose plugin
    ├── deploy_user/             # пользователь deploy (группа docker) + ключ GitHub Actions
    ├── app/                     # /opt/rental, compose из ДЗ6, .env из vault, docker compose up
    └── nginx/                   # reverse proxy, Let's Encrypt (webroot), шаблон конфига
```

```mermaid
flowchart LR
    ctl["Управляющая машина<br/>ansible-playbook site.yml"] -->|SSH root, ключ| vps

    subgraph vps["VPS: Ubuntu 24.04"]
        direction TB
        common[common] --> security[security] --> docker[docker] --> deploy[deploy_user] --> app[app] --> nginx[nginx]
    end

    app -->|docker compose up| ghcr[(GHCR<br/>образы из ДЗ6)]
    nginx -->|certbot webroot| le[(Let's Encrypt)]
    ctl -.->|post_tasks: GET /health| nginx
```

## Запуск

```bash
cd labs/lab5
# пароль vault лежит вне репозитория: ~/.config/itmo-backend/vault_pass
ansible all -m ping --private-key ~/.ssh/<ключ>
ansible-playbook site.yml --private-key ~/.ssh/<ключ>
```

Повторный запуск ничего не меняет (`changed=0`) — плейбук идемпотентный.

Посмотреть или изменить секреты:

```bash
ansible-vault view group_vars/all/vault.yml
ansible-vault edit group_vars/all/vault.yml
```

## Решения

- **Секреты** — в `vault.yml`, зашифрованы AES256. В `.env` на сервере пишутся
  через `blockinfile`, чтобы не затирать строку `IMAGE_TAG`, которую пишет CI (ДЗ6).
- **Compose** берётся из `homeworks/hw6/docker-compose.yml`: Ansible и CI
  разворачивают одно и то же.
- **Сертификат**: сначала nginx с HTTP-конфигом отдаёт `/.well-known/acme-challenge`,
  `certbot certonly --webroot` выпускает сертификат, затем шаблон
  перерисовывается с блоком 443. Продление — `certbot.timer` + хук `reload nginx`.
- **Идемпотентность**: `stat` перед созданием swap и сертификата,
  `changed_when` у команд, `creates` у certbot.
- Перед первым запуском на сервер нужен только SSH-ключ root (по паролю от хостера);
  после плейбука вход по паролю отключён.
