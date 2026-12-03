# ЛР4: развёртывание приложения на удалённом сервере

Микросервисное приложение аренды недвижимости из ЛР3 (api-gateway + 6 сервисов,
PostgreSQL, RabbitMQ) развёрнуто вручную на VPS и опубликовано через nginx
в режиме обратного прокси с HTTPS.

- Сервер: VPS, Ubuntu 24.04, 1 vCPU / 2 ГБ RAM, IP `48.102.171.97`
- Адрес: https://48-102-171-97.sslip.io (sslip.io отдаёт A-запись по IP в имени)
- Каталог приложения на сервере: `/opt/rental`

## Схема

```mermaid
flowchart LR
    client([Клиент]) -->|HTTP :80 → 301| nginx
    client -->|HTTPS :443| nginx

    subgraph vps["VPS 48.102.171.97 · ufw: 22, 80, 443"]
        nginx["nginx<br/>reverse proxy + TLS<br/>(Let's Encrypt)"]

        subgraph docker["docker network app-network"]
            gw["api-gateway<br/>127.0.0.1:8000"]
            auth["auth-service :3001"]
            user["user-service :3002"]
            prop["property-service :3003"]
            rent["rental-service :3004"]
            msg["messaging-service :3005"]
            rev["review-service :3006"]
            db[("postgres:16<br/>app_db")]
            mq[["rabbitmq<br/>UI 127.0.0.1:15672"]]
        end

        nginx -->|"/api/*, /health"| gw
        gw --> auth & user & prop & rent & msg & rev
        auth & user & prop & rent & msg & rev --> db
        prop & rent & rev <--> mq
    end
```

Снаружи открыты только 22, 80, 443 (ufw). Порты сервисов, БД и брокера наружу
не публикуются, api-gateway и UI RabbitMQ слушают только `127.0.0.1`.

## Отличия от ЛР3

| ЛР3 (локально) | ЛР4 (сервер) |
|---|---|
| пароли и JWT-секрет в compose | `.env` с случайными значениями, не в git (`.env.example`) |
| все порты `3001–3006, 5432, 5672, 15672, 8000` на хосте | только `127.0.0.1:8000` и `127.0.0.1:15672` |
| `restart: always` | `restart: unless-stopped` |
| логи без ограничения | json-file, 3 × 10 МБ на контейнер |
| нет проверки шлюза | `GET /health` в api-gateway + docker healthcheck |

## 1. Предварительная настройка сервера

```bash
# вход только по ключу
cat > /etc/ssh/sshd_config.d/00-hardening.conf <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
EOF
sshd -t && systemctl reload ssh

timedatectl set-timezone Europe/Moscow
apt-get update && apt-get upgrade -y
apt-get install -y ca-certificates curl git nginx ufw certbot python3-certbot-nginx

# Docker Engine + compose plugin из официального репозитория
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] \
https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" \
  > /etc/apt/sources.list.d/docker.list
apt-get update && apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker

# swap 2 ГБ: сборка 7 образов на 2 ГБ RAM
swapoff /swapfile; fallocate -l 2G /swapfile; chmod 600 /swapfile; mkswap /swapfile; swapon /swapfile
grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab

# firewall
ufw allow OpenSSH && ufw allow 'Nginx Full' && ufw --force enable
```

## 2. Развёртывание приложения

С локальной машины (из каталога `labs/lab4`):

```bash
rsync -az --delete --chown=root:root --exclude node_modules --exclude dist --exclude .env \
  ./ root@48.102.171.97:/opt/rental/
```

На сервере:

```bash
cd /opt/rental
cp .env.example .env && chmod 600 .env
for k in POSTGRES_PASSWORD RABBITMQ_PASSWORD JWT_SECRET_KEY SERVICE_TOKEN; do
  sed -i "s|^$k=.*|$k=$(openssl rand -hex 32)|" .env
done

docker compose build
docker compose up -d
docker compose ps
```

## 3. nginx как обратный прокси + HTTPS

```bash
cp /opt/rental/nginx/rental.conf /etc/nginx/sites-available/rental.conf
ln -sf /etc/nginx/sites-available/rental.conf /etc/nginx/sites-enabled/rental.conf
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

certbot --nginx -d 48-102-171-97.sslip.io --redirect \
  --agree-tos --register-unsafely-without-email --non-interactive
```

certbot сам добавляет блок `listen 443 ssl` и редирект с HTTP на HTTPS,
продление делает `certbot.timer`.

## 4. Проверка (демонстрация на защите)

```bash
curl -i https://48-102-171-97.sslip.io/health
curl -I http://48-102-171-97.sslip.io/health              # 301 -> https

# регистрация и логин через nginx -> gateway -> auth-service
curl -s -X POST https://48-102-171-97.sslip.io/api/v1/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@example.com","password":"Passw0rd!","first_name":"Demo","last_name":"User"}'
curl -s -X POST https://48-102-171-97.sslip.io/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@example.com","password":"Passw0rd!"}'

curl -s https://48-102-171-97.sslip.io/api/v1/properties

# порты сервисов недоступны снаружи
nc -zv -w3 48.102.171.97 8000   # refused / timeout
nc -zv -w3 48.102.171.97 5432

# на сервере
docker compose -f /opt/rental/docker-compose.yml ps
docker compose -f /opt/rental/docker-compose.yml logs --tail 20 api-gateway
ss -tlnp
ufw status
```

Панель RabbitMQ: `ssh -L 15672:127.0.0.1:15672 root@48.102.171.97`, затем http://localhost:15672.

## Обновление

```bash
rsync ... (как выше)
ssh root@48.102.171.97 'cd /opt/rental && docker compose up -d --build'
```

Автоматизация этого шага — ДЗ6 (GitHub Actions).
