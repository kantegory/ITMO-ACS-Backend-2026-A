# ЛР6. Размещение файлов на Debian

Стенд использует CarpetShop из ЛР3, развёрнутый в /opt/carpetshop по ЛР5. Файлы lab6 размещены в /root/lab6. Секреты создаются на сервере. Образцы *.env.example не содержат рабочих значений.

## Мониторинг

Создайте /root/lab6/grafana.env по образцу grafana.env.example и задайте пароль. Ограничьте доступ к файлу командой chmod 600. Запустите docker compose up -d из /root/lab6/monitoring при наличии сети carpetshop_default. Из этого же каталога запускаются verify.py, verify-logs.py, verify-grafana.py и ../test-dash.py через python3.

## Sentry

1. Исходная версия https://github.com/getsentry/self-hosted.git — 26.12.2, коммит bf02fbc61fa65ffb81bbde89f0ad03aacde71375. Каталог /opt/sentry-26.12.2. На стенде использовался Docker Compose 2.39.4. Для локального плагина задайте DOCKER_CONFIG=/opt/sentry-26.12.2/.docker.
2. Обновите четыре параметра в штатном .env по settings.env.example, сохранив остальные строки. Установщик запускался командой ./install.sh --skip-user-creation --no-report-self-hosted-issues --no-apply-automatic-config-updates. В созданном sentry/sentry.conf.py задайте "workers": 1. Не переносите ключи установки между стендами.
3. Скопируйте sentrylab.slice в /etc/systemd/system/, выполните systemctl daemon-reload. Создайте внутреннюю сеть docker network create --internal carpetshop_sentry, если её ещё нет. Скопируйте docker-compose.override.yml и lab6-start.sh из этого каталога в /opt/sentry-26.12.2. Скрипт предполагает наличие подготовленного файла подкачки /opt/sentry-lab6.swap размером 2 ГиБ с правами 600.
4. На ВМ с 8 ГиБ RAM запускайте из каталога Sentry bash lab6-start.sh. Скрипт поднимает только часть профиля errors-only. Проверяйте docker compose ps -a и /_health/. На стенде наблюдались остановки потребителей Kafka. Доступность веб-интерфейса сама по себе не подтверждает обработку событий.
5. Создайте администратора через docker compose exec web sentry createuser и проект CarpetShop (Express). В /root/lab6/sentry.env подставьте публичный ключ и ID проекта по образцу sentry.env.example. Для связи контейнеров используется сетевой псевдоним sentry-ingest. Установите права 600 на файл.
6. В /root/lab6/sentry установите зависимости через npm ci --ignore-scripts (Node.js 22). Файл /root/lab6/carpetshop/docker-compose.override.yml предназначен для /opt/carpetshop. Сохраните прежний override перед заменой. Файл подключает SDK и общий create-service-app.ts к пяти сервисам. После применения docker compose up -d в каталоге магазина проверьте маршрутизацию API Gateway.
7. Для проверки одного сервиса из /opt/carpetshop выполните docker compose exec -T catalog-service node /opt/lab6-sentry/report.cjs. Проверьте событие в Issues и стек вызовов. Скрипт /root/lab6/test-sentry-api.sh предназначен только для учебной ВМ. Он временно меняет контроллер внутри контейнера, перезапускает каталог и восстанавливает файл с проверкой SHA-256. Тесты recovery.py и test-alert.py также могут прерывать доступность сервиса.

В evidence сохранены результаты тестов, а не рабочие данные. Новые start.time и end.time создаёт load-test/run.sh. Скрипт check-load.py запускается из load-test. Для повторного запуска используйте актуальные метрики.
