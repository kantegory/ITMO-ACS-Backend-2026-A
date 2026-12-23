# Railway VM — ЛР4 и ДЗ6

## ЛР4 — ручное развёртывание

1. Войти в свою VM через `ssh railway.new`. Проверить Docker, Docker Compose и wget. На Ubuntu при отсутствии Compose установить `docker-compose-v2` через apt.
2. Перенести исходники Fitness в отдельный каталог VM. Для GitHub Actions этот каталог проекта должен стать корнем собственного репозитория.
3. Под пользователем развёртывания, имеющим доступ к Docker и к каталогу настроек, создать `/etc/fitness/.env` с правами 0600. Взять имена переменных из `.env.example`, задать случайные секреты (например, через `openssl rand -hex 32`) и установить `PUBLIC_PORT=8080`. Сохранить тот же файл для обновлений.
4. Из корня проекта запустить `ENV_FILE=/etc/fitness/.env sh deployment/deploy.sh`. Проверить контейнеры командой `docker compose -p fitness-deployment --env-file /etc/fitness/.env -f docker-compose.prod.yml ps`.
5. Проверить `/health` по публичному HTTPS URL Railway с другого устройства. Затем проверить регистрацию, вход и получение профиля. В отчёт включить результаты без JWT и секретов.

## ДЗ6 — автоматическое обновление той же VM

1. В собственном закрытом GitHub-репозитории создать ветку `feat/hw6`. Хранить workflow в `.github/workflows/deploy.yml` в корне.
2. В Settings → Actions → Runners зарегистрировать Linux x64 self-hosted runner для этого репозитория на той же VM. При регистрации добавить метку `fitness-railway`. Запустить runner через `./run.sh` из его каталога. Использовать доверенный репозиторий и ограничить доступ на запись: runner имеет доступ к Docker и серверным секретам.
3. В окружении GitHub Actions `production` создать переменную `FITNESS_PUBLIC_URL` с публичным HTTPS-адресом VM. Пользователь runner должен иметь доступ к Docker и читать `/etc/fitness/.env`.
4. Сделать push в `feat/hw6`. В Actions проверить успешное завершение обоих jobs. Workflow выполняет сборку и тесты на GitHub, затем развёртывает код на VM и проверяет локальный и публичный endpoints. Сохранить ссылку на запуск и SHA коммита для отчёта.

После сна или перезапуска VM проверить, что Docker доступен, runner находится Online и публичный URL отвечает. При необходимости запустить runner повторно.
