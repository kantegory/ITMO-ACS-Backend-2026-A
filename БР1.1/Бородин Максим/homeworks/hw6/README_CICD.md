# ДЗ6 — GitHub Actions и автодеплой на ВМ
**Бородин Максим, БР1.1**

Доработал [CI](../../../../.github/workflows/ci.yml) для [ЛР2](../../labs/lab2). Деплой идёт на сервер из [ЛР4](../../labs/lab4).

## Что проверяю

1. На push и pull request по моей папке или workflow собираю ЛР1 и все пять сервисов ЛР2. Запускаю `go test`, `go build` и `go vet`, в том числе для общего модуля.
2. Собираю Docker-образы, запускаю PostgreSQL, Redpanda и сервисы. [Скрипт проверки](scripts/check.sh) создаёт администратора в тестовой базе и запускает [старую коллекцию](../../labs/lab2/postman_collection.json) и коллекцию из [ДЗ9](../hw9).
3. Проверяю конфигурацию Ansible, Docker Compose и сборку манифестов Kubernetes. Ручной запуск и PR заканчиваются проверками.
4. Для push в `100bench:main` [changes.sh](scripts/changes.sh) смотрит изменения за весь push. При изменении одного отчёта деплой пропускается.

## Подготовка

На чистой ВМ можно использовать [ЛР5](../../labs/lab5). Для ручной настройки один раз выполняю [server-setup.sh](scripts/server-setup.sh) под пользователем `ubuntu`, подключаю Nginx из ЛР4 и заново захожу по SSH.

```bash
cd '/opt/restaurant-booking/repo/БР1.1/Бородин Максим/homeworks/hw6'
bash scripts/deploy.sh
cat /opt/restaurant-booking/current.sha
curl -f http://127.0.0.1/restaurants
```

В GitHub создаю окружение `vm` с доступом только для ветки `main`. В Secrets добавляю `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_KEY` и `DEPLOY_KNOWN_HOSTS` с проверенным ключом сервера. При необходимости задаю `DEPLOY_PORT` и `DEPLOY_PATH`. По умолчанию используются порт 22 и `/opt/restaurant-booking`.

Для SSH в группе безопасности разрешаю адрес runner. Для выделенного Linux runner с постоянным IP его метка задаётся в переменной репозитория `DEPLOY_RUNNER`. По умолчанию используется `ubuntu-latest`, у него адрес может меняться. На время проверки задаю переменную репозитория `DEPLOY_TARGET=vm`. Без неё автодеплой выключен.

## Обновление и откат

[deploy.sh](scripts/deploy.sh) получает коммит из `origin/main`, распаковывает код по SHA в `releases` и запускает Compose. Файл `.env` лежит отдельно. Для подключения мониторинга [ЛР6](../../labs/lab6) добавляю `GRAFANA_PASSWORD` в `.env` и создаю пустой файл `/opt/restaurant-booking/monitoring`.

После запуска проверяю `/health` и `/restaurants`. При ошибке скрипт повторно запускает предыдущую версию, если она была. Для ручного отката передаю полный SHA старого коммита аргументом `bash scripts/deploy.sh "$OLD_SHA"`. Данные и миграции автоматически не откатываю.

После push сверяю `current.sha` с коммитом из [Actions](https://github.com/100bench/ITMO-ACS-Backend-2026-A/actions/workflows/ci.yml). После проверки убираю `DEPLOY_TARGET`. Для остановки использую команду из ЛР4.

## Результат

Локально собраны семь образов, прошли проверки Go и 60 проверок Newman в двух коллекциях. На тестовом репозитории с заглушками Docker и HTTP проверил выбор изменений, обновление по SHA и откат при сбое сборки. Проверку по SSH на ВМ ещё нужно выполнить.
