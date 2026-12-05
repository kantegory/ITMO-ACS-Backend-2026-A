# ДЗ8: CI/CD для облачной инфраструктуры

## Задача

Реализовать автоматизированный pipeline непрерывной интеграции и доставки компонентов приложения в облачную инфраструктуру.

## Ход работы

Workflow .github/workflows/backend-cloud.yml запускается для pull request, push в main и вручную. Сначала проверяются OpenAPI, Postman, Ansible, Helm, Terraform, shell, k6 и MkDocs; затем шесть Dockerfile собираются параллельно.

Pull request проверяет сборку без публикации. Main публикует GHCR-образы с SHA коммита. Deploy активируется переменной CLOUD_DEPLOY_ENABLED=true после bootstrap окружения restaurant-cloud. Нужны KUBE_CONFIG_B64, KUBE_CONTEXT, CLOUD_HOST и доступ runner к API.

Релиз устанавливается через Helm с ожиданием readiness. После rollout запускаются k6 smoke и Postman; отчёты сохраняются как artifacts. Kubeconfig удаляется в завершающем шаге. Старый SSH workflow отключается при активации cloud pipeline.

Actionlint прошёл без ошибок. Docker-сборка в GitHub, публикация образов и облачный rollout ещё не запускались. Неуспешный Helm rollout откатывается автоматически; ошибка smoke после rollout требует проверки и явного helm rollback.

## Вывод

Pipeline реализован и проверен анализатором. Сквозная доставка требует настроенного GitHub environment и кластера достаточной ёмкости; она не выполнялась в согласованном режиме ограниченных проверок.

Подробная инструкция: [документация](../../homeworks/hw9/docs/index.md).
