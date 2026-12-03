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
  #text(size: 18pt)[Лабораторная работа №4]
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

Провести предварительную настройку удалённого сервера, развернуть на нём приложение из ЛР3 и настроить nginx в режиме обратного прокси для доступа к приложению извне.

= Ход работы

== Сервер

Арендован VPS: Ubuntu 24.04, 1 vCPU, 2 ГБ RAM, IP `48.102.171.97`. Отдельного домена нет, поэтому используется `48-102-171-97.sslip.io` — сервис sslip.io резолвит такое имя в IP, записанный в нём.

Схема развёртывания:

#figure(
  image("img/architecture.png", width: 100%),
  caption: [Схема развёртывания],
)

== Предварительная настройка

Вход по SSH оставлен только по ключу:

```bash
cat > /etc/ssh/sshd_config.d/00-hardening.conf <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
EOF
systemctl reload ssh
```

Установлены nginx, certbot и Docker из официального репозитория, добавлен swap на 2 ГБ (без него сборка образов на 2 ГБ RAM упиралась в память), включён ufw — открыты только 22, 80 и 443:

```bash
apt-get install -y nginx ufw certbot python3-certbot-nginx
apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
ufw allow OpenSSH && ufw allow 'Nginx Full' && ufw enable
```

#figure(
  image("img/setup.png", width: 75%),
  caption: [Установленные компоненты и правила ufw],
)

== Развёртывание приложения

Для сервера сделан отдельный `docker-compose.yml` на основе ЛР3. Изменения:

- пароли БД, RabbitMQ, JWT-секрет и сервисный токен вынесены в `.env` (в репозитории только `.env.example`), значения сгенерированы `openssl rand -hex 32`;
- убраны все проброшенные порты сервисов и БД, api-gateway слушает только `127.0.0.1:8000`, панель RabbitMQ — `127.0.0.1:15672`;
- в api-gateway добавлен `GET /health` и healthcheck контейнера;
- ограничен размер логов контейнеров (`max-size: 10m`, `max-file: 3`).

```yaml
  api-gateway:
    build: ./services/api-gateway
    restart: unless-stopped
    ports:
      - "127.0.0.1:8000:8000"
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:8000/health"]
```

Код скопирован на сервер в `/opt/rental` через `rsync`, после чего:

```bash
cd /opt/rental
cp .env.example .env && chmod 600 .env   # + генерация секретов
docker compose build
docker compose up -d
```

#figure(
  image("img/ps.png", width: 100%),
  caption: [Запущенные контейнеры],
)

== nginx как обратный прокси

Конфиг `/etc/nginx/sites-available/rental.conf`: запросы `/api/` и `/health` проксируются на api-gateway, служебные эндпоинты `internal` закрыты, остальное — 404.

```nginx
upstream api_gateway {
    server 127.0.0.1:8000;
}

server {
    listen 80;
    server_name 48-102-171-97.sslip.io;

    location ~ ^/api/v1/(.+/)?internal(/|$) {
        return 404;
    }

    location /api/ {
        proxy_pass http://api_gateway;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location = /health {
        proxy_pass http://api_gateway/health;
    }

    location / {
        return 404;
    }
}
```

Сертификат Let's Encrypt получен через certbot, он же добавил `listen 443 ssl` и редирект с HTTP на HTTPS:

```bash
ln -s /etc/nginx/sites-available/rental.conf /etc/nginx/sites-enabled/
rm /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx
certbot --nginx -d 48-102-171-97.sslip.io --redirect
```

#figure(
  image("img/nginx.png", width: 90%),
  caption: [Проверка конфига, открытые порты, сертификат],
)

Снаружи слушают только sshd и nginx, api-gateway и RabbitMQ — на `127.0.0.1`.

== Проверка

Запросы с локальной машины: health по HTTPS, редирект с HTTP, регистрация и получение профиля (gateway → auth-service → user-service), список объявлений. Служебный эндпоинт возвращает 404, порты сервисов и БД снаружи недоступны.

#figure(
  image("img/curl.png", width: 100%),
  caption: [Проверка извне],
)

#figure(
  image("img/browser.png", width: 100%),
  caption: [Ответ `/health` в браузере по HTTPS],
)

= Вывод

Приложение из ЛР3 развёрнуто на VPS в Docker и доступно по адресу https://48-102-171-97.sslip.io. nginx работает как обратный прокси с HTTPS, наружу открыты только 22, 80 и 443, сервисы, БД и брокер доступны только внутри сервера. Секреты вынесены из compose в `.env`.
