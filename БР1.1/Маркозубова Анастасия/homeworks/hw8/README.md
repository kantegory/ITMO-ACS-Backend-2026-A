# ДЗ8. CI/CD для Kubernetes

Workflow `hw8-cloud.yml` реагирует на push в ветку hw8-cloud. Сначала GitHub Actions проверяет сборку TypeScript. Затем runner передаёт исходники через SSH на ВМ. Скрипт собирает шесть OCI-образов с тегом SHA коммита, импортирует их в containerd и обновляет Deployment в namespace backend-lab7. Проверка после обновления обращается к nginx и API. При ошибке скрипт пытается вернуть изменённым Deployment предыдущую ревизию.

Перед запуском нужен рабочий кластер ЛР7 и четыре секрета DEPLOY_HOST, DEPLOY_USER, DEPLOY_SSH_KEY, DEPLOY_KNOWN_HOSTS. Код приложения лежит в homeworks/hw6/app. Пример запуска: https://github.com/mmmilkinnn/ITMO-ACS-Backend-2026-A/actions/runs/47678145027
