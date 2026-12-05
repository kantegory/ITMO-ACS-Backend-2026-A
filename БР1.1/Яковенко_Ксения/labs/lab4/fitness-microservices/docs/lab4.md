# ЛР4: ручное развёртывание на удалённом сервере

## Что это за проект и где его открыть

Это серверная часть фитнес-платформы. Код написан на **TypeScript**, выполняется в **Node.js**, HTTP-запросы обрабатывает **Express**. **TypeORM** работает с PostgreSQL. Пользователи, тренировки, планы, прогресс, статьи, файлы и уведомления обслуживаются семью отдельными сервисами. Восьмое приложение — API Gateway, общая точка входа. RabbitMQ доставляет события от сервиса планов сервису уведомлений.

Папка с исходниками — `fitness-microservices`, открывай её в редакторе (например, VS Code: «Файл → Открыть папку»). Команды Docker выполняются в терминале **из этой папки**. `src` — исходный код, `docker` — инструкции сборки, `postman` — готовые запросы. Исходная ЛР3 и её ZIP-архив находятся отдельно в соседней папке `lab3`. Эта копия проекта предназначена для ЛР4.

Графического сайта здесь нет. Браузер показывает JSON, Postman позволяет отправлять POST-запросы, входить в аккаунт и передавать токен.

Для воспроизведения ЛР3 на компьютере: запусти Docker Desktop, открой терминал в папке проекта и выполни:

```powershell
docker compose up --build -d
docker compose --profile tools run --rm seed
```

Открой `http://localhost:3000/health/services`, затем `http://localhost:3000/api/workouts`. Это локальная проверка, она не заменяет удалённый сервер для ЛР4.

## Что меняется в ЛР4

```text
Браузер / Postman на твоём компьютере
       → интернет → IP сервера:80 → nginx (на сервере)
       → 127.0.0.1:3000 → API Gateway (Docker)
       → нужный микросервис → PostgreSQL
                           → RabbitMQ → уведомления
```

Nginx принимает внешний HTTP-запрос и передаёт его приложению — это и называется обратным прокси. Gateway выбирает бизнес-сервис. PostgreSQL хранит данные, RabbitMQ передаёт события. Docker Compose запускает весь набор контейнеров.

`docker-compose.server.yml` — **самостоятельный** файл, его запускают с `-f`, без добавления локального Compose. На хосте доступен только Gateway и только через `127.0.0.1:3000`. Базы, RabbitMQ и доменные сервисы не публикуют порты. Имена проекта и томов ЛР4 отличаются от ЛР3.

## 1. Получить сервер

Нужен удалённый Linux-сервер с публичным IP и SSH-доступом. Сначала уточни у преподавателя, предоставляет ли вуз сервер. Для инструкции ниже предполагается **отдельный чистый Ubuntu Server 24.04 LTS**, пользователь с `sudo` и стандартный SSH-порт 22. Другую ОС или уже занятый сервер сначала нужно проверить.

В качестве стартового ориентира для этого набора контейнеров: 2 CPU, 4 ГБ RAM и 25 ГБ диска; это оценка, сборке может потребоваться больше памяти. Домен для задания не обязателен — можно обращаться по IP.

В командах замени `SERVER_IP` реальным адресом, а `LOGIN` — выданным SSH-логином. Пароль вводится только в приглашении SSH. Приватный ключ не копируют в проект.

## 2. Подключиться и установить зависимости

**На Windows, PowerShell:**

```powershell
ssh LOGIN@SERVER_IP
```

Далее команды выполняются **на Ubuntu по SSH**:

```bash
sudo apt update
sudo apt install -y ca-certificates curl openssl nginx ufw
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
sudo tee /etc/apt/sources.list.d/docker.sources > /dev/null <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "$VERSION_CODENAME")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker nginx
sudo docker version
sudo docker compose version
nginx -v
```

Node.js, PostgreSQL и RabbitMQ на Ubuntu отдельно устанавливать не нужно: они находятся в контейнерах. Nginx устанавливаем на сам сервер, чтобы явно показать его настройку в ЛР4. Команды установки Docker взяты из [официальной инструкции](https://docs.docker.com/engine/install/ubuntu/).

## 3. Перенести проект

**На Windows, в новом окне PowerShell из папки `fitness-microservices`:**

```powershell
tar --exclude=node_modules --exclude=dist --exclude=.git --exclude=.env --exclude=.env.server --exclude=uploads -czf ../fitness-lab4.tar.gz .
scp ../fitness-lab4.tar.gz LOGIN@SERVER_IP:~/
```

**На сервере по SSH:**

```bash
mkdir -p ~/fitness-lab4
tar -xzf ~/fitness-lab4.tar.gz -C ~/fitness-lab4
cd ~/fitness-lab4
bash deploy/create-server-env.sh
sudo docker compose --env-file .env.server -f docker-compose.server.yml config --quiet
sudo docker compose --env-file .env.server -f docker-compose.server.yml up --build -d --wait --wait-timeout 300
sudo docker compose --env-file .env.server -f docker-compose.server.yml --profile tools run --build --rm seed
sudo docker compose --env-file .env.server -f docker-compose.server.yml ps
curl -fsS http://127.0.0.1:3000/health/services
```

Ожидается семь значений `ok`. `/health/services` возвращает HTTP 200 даже при недоступном сервисе, поэтому нужно проверить и содержимое JSON.

Скрипт создаёт случайные пароли и токены в `.env.server`, не выводит их и не перезаписывает существующий файл. Этот файл исключён из Git и Docker build context. Сохрани его: при повторном запуске нужны прежние значения. Пароли PostgreSQL и RabbitMQ применяются при первом создании томов; замена файла не меняет пароль в существующей базе.

В учебном варианте семь ролей PostgreSQL используют общий случайный пароль; для реальной эксплуатации их следует разделить. После seed появляются демонстрационные аккаунты `user@example.com / User12345!` и `trainer@example.com / Trainer123!`. Используй только учебные данные: конфигурация предоставляет HTTP без TLS, а проект использует автоматическое создание таблиц (`synchronize`).

## 4. Настроить nginx и внешний доступ

**На сервере, из `~/fitness-lab4`:**

```bash
sudo install -m 644 deploy/nginx.conf /etc/nginx/sites-available/fitness
sudo ln -sfn /etc/nginx/sites-available/fitness /etc/nginx/sites-enabled/fitness
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
curl -i http://127.0.0.1/health
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw enable
sudo ufw status
```

Удаляется только ссылка стандартного сайта Ubuntu. Эти команды предназначены для выделенного учебного сервера. Если SSH использует другой порт, разреши именно его **до** включения UFW. В панели провайдера также разреши входящие TCP 22 и 80, если там есть сетевой firewall. Порты 3000–3007, 5432, 5672 и 15672 открывать не требуется.

В `deploy/nginx.conf` директива `proxy_pass http://127.0.0.1:3000` сохраняет путь запроса: `/api/workouts` попадёт в тот же маршрут Gateway. Заголовки передают исходный адрес и протокол. Лимит 15 МБ соответствует лимиту JSON в Express. Подробнее: [документация nginx](https://nginx.org/en/docs/http/ngx_http_proxy_module.html).

## 5. Проверить с компьютера

**Windows, PowerShell:**

```powershell
curl.exe -i http://SERVER_IP/health
curl.exe http://SERVER_IP/health/services
curl.exe http://SERVER_IP/api/workouts
curl.exe http://SERVER_IP/api/training-plans
```

В браузере открой `http://SERVER_IP/health/services`. В корне `http://SERVER_IP/` nginx показывает короткую подсказку о маршрутах.

В Postman импортируй `postman/Fitness_Microservices_HW5_Lab3.postman_collection.json`. В переменных коллекции замени адрес `http://localhost:3000` на `http://SERVER_IP` (без `:3000`), сохрани. Выполни Login user → List plans → Enroll user → через несколько секунд Notifications. Токен входа даёт право выполнять запросы от имени пользователя.

## Если что-то не работает

| Симптом | Что проверить |
| --- | --- |
| SSH не подключается | IP, логин, ключ и разрешённый порт SSH в панели провайдера |
| Сборка завершилась с ошибкой | Последние строки ошибки; доступ к Docker Hub/npm, свободную память и диск |
| nginx показывает 502 | Запущен ли Gateway; работает ли `curl http://127.0.0.1:3000/health` на сервере |
| `/health/services` содержит `unavailable` | Логи соответствующего сервиса, состояние PostgreSQL/RabbitMQ |
| Локальный curl на сервере работает, внешний нет | UFW, firewall провайдера, публичный IP |
| На главной странице Welcome to nginx | Активирован ли `fitness`, удалена ли ссылка `sites-enabled/default`, выполнен ли reload |
| Пустой список тренировок | Выполнен ли seed именно с серверным Compose и `.env.server` |
| Permission denied у Docker на Windows | Запущен ли Docker Desktop, разрешён ли доступ к нему текущему пользователю |

Диагностика на сервере:

```bash
cd ~/fitness-lab4
sudo docker compose --env-file .env.server -f docker-compose.server.yml ps -a
sudo docker compose --env-file .env.server -f docker-compose.server.yml logs --tail=100
sudo nginx -t
sudo tail -n 30 /var/log/nginx/fitness.error.log
sudo ss -lntp
free -h
df -h
```

Обновление после переноса новых исходников: повтори `up --build -d --wait --wait-timeout 300`. Остановка: `sudo docker compose --env-file .env.server -f docker-compose.server.yml down`. Данные остаются в томах. Не добавляй `-v`: это удаляет базу и файлы.

## Как сдавать

Покажи преподавателю:

1. SSH-терминал и версию Ubuntu (`cat /etc/os-release`), Docker и nginx.
2. `docker compose ... ps`: все десять постоянно работающих контейнеров запущены (seed — временный).
3. `deploy/nginx.conf` и успешный `sudo nginx -t`.
4. Запрос с твоего компьютера по публичному IP: `/health/services` со всеми `ok`, затем `/api/workouts` с данными.
5. Запрос входа и один защищённый запрос в Postman.
6. Запись в `/var/log/nginx/fitness.access.log`, подтверждающую, что запрос прошёл через nginx.

Короткое объяснение своими словами:

> Я развернула фитнес-API на удалённом Ubuntu-сервере. Установила Docker Engine, Compose и nginx. В контейнерах работают Gateway, семь бизнес-сервисов, PostgreSQL и RabbitMQ. Nginx слушает порт 80 и передаёт запросы Gateway на 127.0.0.1:3000. Gateway выбирает нужный сервис. Внутренние сервисы и база не публикуют порты. Данные сохраняются в Docker volumes, а контейнеры перезапускаются по политике unless-stopped.

«Ручное развёртывание» здесь означает, что ты сама подключаешься по SSH, устанавливаешь зависимости, переносишь файлы и запускаешь команды; CI/CD не используется.

Частые вопросы: **Почему не localhost в браузере?** Он означает твой компьютер; удалённый сервер имеет свой IP. **Чем nginx отличается от Gateway?** Nginx принимает внешний HTTP-трафик, Gateway знает маршруты приложения и проверяет авторизацию. **Где данные после перезапуска?** В постоянных томах. **Почему работает после закрытия SSH?** Контейнеры запущены в фоне (`-d`), Docker работает как системная служба.

## Материалы для отчёта

Укажи цель, реальную ОС и IP сервера, установленные зависимости, порядок переноса и запуска, схему выше, конфигурацию nginx и результаты проверок. Сделай скриншоты пунктов демонстрации. Не включай `.env.server`, пароли, приватные ключи и токены. До получения сервера и успешных внешних запросов лабораторная подготовлена, но удалённое развёртывание ещё не выполнено.

## Выполненная локальная проверка подготовки (5 декабря 2026)

Серверный Compose проверен командой `config --quiet`, образы собраны с использованием Docker cache, десять контейнеров запущены до состояния healthy на новых томах. Инициализация семи БД со случайным паролем и seed завершились успешно. Проверены семь `ok` в `/health/services`, получение тренировок, вход пользователя и запрос `/api/users/me` с Bearer-токеном.

Поскольку порт 3000 уже занимала работающая ЛР3, только для проверки Gateway публиковался на `127.0.0.1:13000` через временный Compose override. Проверка nginx выполнена в отдельном контейнере `nginx:stable-alpine`, разделяющем сетевое пространство Gateway: использовался исходный `deploy/nginx.conf` с `127.0.0.1:3000`. `nginx -t` прошёл, `/health/services` и `/api/workouts` через nginx вернули HTTP 200; записи появились в access log.

Временные контейнеры остановлены и удалены, тома с учебными данными и локальный `.env.server` сохранены. Работающие контейнеры ЛР3 не менялись. Установка пакетов на Ubuntu, системная служба nginx, UFW и доступ через интернет ещё требуют настоящего сервера; локальная проверка их не подтверждает.
