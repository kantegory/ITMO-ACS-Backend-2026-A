# ЛР4. Развёртывание приложения на удалённом сервере

Шестак Богдан, БР1.2. Вариант: сайт для поиска работы.

Папка `lab4` содержит весь проект: исходники и Dockerfile пяти сервисов,
Docker Compose и конфигурацию nginx. Для загрузки на GitHub и запуска на сервере
достаточно этой папки. Сервисы скопированы из ЛР3, внешних путей сборки нет.

```text
lab4/
├── api-gateway/
├── application-service/
├── auth-service/
├── resume-service/
├── vacancy-service/
├── nginx/default.conf
├── docker-compose.yml
├── .env.example
└── README.md
```

## Схема доступа

```text
Клиент → SERVER_IP:8020 → nginx (gateway):80 → api-gateway:8000
                                                ├── auth-service:8001
                                                ├── vacancy-service:8002
                                                ├── resume-service:8003
                                                └── application-service:8004
```

Единственный опубликованный порт — **8020**. Микросервисы и RabbitMQ доступны
внутри Docker-сети. У каждого бизнес-сервиса собственная SQLite в постоянном
томе; RabbitMQ также использует постоянный том. Настроены healthcheck, ожидание
готовности зависимостей, автоматический перезапуск и ограничение размера логов.
В API Gateway маршрут `/health` объявлен перед универсальным маршрутом.

## 1. Подготовка удалённого сервера

Команды рассчитаны на Ubuntu 24.04 LTS с SSH и sudo. Замените `SERVER_IP`,
`SERVER_USER` и `REPOSITORY_URL` своими значениями.

Подключитесь с рабочего компьютера:

```bash
ssh SERVER_USER@SERVER_IP
```

На сервере установите Docker из официального репозитория:

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git openssl ufw
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
. /etc/os-release
sudo tee /etc/apt/sources.list.d/docker.sources > /dev/null <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: ${UBUNTU_CODENAME:-$VERSION_CODENAME}
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo docker version
sudo docker compose version
```

Python, nginx и RabbitMQ устанавливаются в контейнеры, отдельно на хосте они
не требуются. Разрешите SSH и порт приложения перед включением firewall:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 8020/tcp
sudo ufw enable
sudo ufw status
```

Для нестандартного порта SSH разрешите его фактическое значение. В панели
облачного провайдера также разрешите входящий TCP 8020 и SSH. Docker управляет
собственными правилами NAT; в Compose опубликован только порт 8020.

## 2. Загрузка проекта

Загрузите всю папку `lab4` в `БР1.2/Шестак_Богдан/labs/lab4` на GitHub.
На сервере клонируйте репозиторий и перейдите в неё:

```bash
git clone REPOSITORY_URL ~/backend-course
cd ~/backend-course/БР1.2/Шестак_Богдан/labs/lab4
```

Если ЛР4 находится в отдельной ветке, клонируйте её командой
`git clone --branch BRANCH_NAME REPOSITORY_URL ~/backend-course`.

Можно передать только `lab4` напрямую с рабочего компьютера, находясь в `labs`:

```bash
scp -r lab4 SERVER_USER@SERVER_IP:~/
```

Тогда рабочая директория на сервере — `~/lab4`. Все следующие команды
выполняются внутри загруженной папки `lab4`.

## 3. Настройка секретов и запуск

При первой установке создайте `.env` с независимыми случайными секретами:

```bash
umask 077
printf 'SECRET_KEY=%s\nRABBITMQ_PASSWORD=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .env
chmod 600 .env
```

Для ручного заполнения есть `.env.example`. Используйте hex-пароль RabbitMQ,
чтобы он корректно передавался в AMQP URL. Не перезаписывайте `.env` при
обновлении: RabbitMQ сохраняет пользователя и пароль в томе. Изменение переменной
не меняет пароль уже существующего пользователя.

```bash
sudo docker compose config --quiet
sudo docker compose up -d --build --wait --wait-timeout 300
sudo docker compose ps
sudo docker compose exec -T gateway nginx -t
curl -fsS http://127.0.0.1:8020/health
```

Все семь контейнеров должны иметь состояние `healthy`. Только у `gateway`
должна отображаться публикация `8020->80/tcp`. Ожидаемый ответ `/health`:

```json
{"status":"ok","service":"api-gateway"}
```

## 4. Проверка доступа извне

С другого компьютера выполните:

```bash
curl -fsS http://SERVER_IP:8020/health
curl -fsS http://SERVER_IP:8020/vacancies
```

В PowerShell используйте `curl.exe`. Откройте `http://SERVER_IP:8020/` — nginx
перенаправит на `/docs`. Swagger шлюза описывает универсальный прокси-маршрут,
а не объединённую спецификацию четырёх сервисов.

Основные запросы через тот же порт:

| Метод | Путь | Назначение |
| --- | --- | --- |
| POST | `/auth/register` | Регистрация |
| POST | `/auth/login` | Вход |
| GET | `/users/me` | Профиль с Bearer JWT |
| GET | `/vacancies` | Список вакансий |
| GET | `/resumes` | Резюме с Bearer JWT |

Nginx передаёт URI, параметры, тело запроса, Authorization и X-Forwarded-*
в API Gateway. Бизнес-маршрутизация выполняется шлюзом, включая
`/vacancies/{id}/apply` и `/vacancies/{id}/applications`.

## 5. Обслуживание и отчёт

Просмотр логов:

```bash
sudo docker compose logs --tail=100 gateway api-gateway
sudo docker compose logs --tail=100 rabbitmq application-service
```

После изменения конфигурации nginx:

```bash
sudo docker compose exec -T gateway nginx -t
sudo docker compose exec -T gateway nginx -s reload
```

Обновление после загрузки изменений на GitHub:

```bash
git pull --ff-only
sudo docker compose up -d --build --wait --wait-timeout 300
```

Остановка с сохранением баз и очереди: `sudo docker compose down`.
Не добавляйте `-v` / `--volumes`, если данные нужно сохранить.
Тома ЛР4 отдельные, данные из запущенной ЛР3 автоматически не переносятся.

Для отчёта сохраните реальные результаты: сведения об ОС сервера, версии Docker
и Compose, настройки firewall, вывод `docker compose ps`, `nginx -t`, внешний
запрос `/health` и скриншот доступа через `SERVER_IP:8020`.
Секреты из `.env` и JWT в отчёт и GitHub не включайте.

Конфигурация подготовлена для удалённого запуска. Само развёртывание необходимо
подтвердить на вашем сервере после выполнения инструкции.
