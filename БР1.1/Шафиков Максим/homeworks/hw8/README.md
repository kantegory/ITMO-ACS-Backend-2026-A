# ДЗ8. CI/CD Job Search API

GitHub Actions проверяет Go-код, собирает образ, прогоняет коллекцию Newman на PostgreSQL и публикует образ в GHCR с тегом SHA коммита. Отдельная задача скачивает опубликованный образ и передаёт его по SSH на VPS. На сервере образ импортируется в containerd K3s. Затем изменяется образ Deployment, проверяются rollout и ответ на `GET /v1/skills`. При неудачном rollout скрипт восстанавливает предыдущий образ.

## Что лежит в репозитории

| Файл | Назначение |
| --- | --- |
| `.github/workflows/hw8-deploy.yml` | Сборка, тесты, публикация в GHCR, доставка и ручной откат. |
| `compose.ci.yml` | Добавляет локальный порт API к Compose-стенду ДЗ10 для Newman. |
| `vps/kustomization.yaml` | Повторно использует ресурсы ЛР7. Профиль VPS включает API и PostgreSQL. Правило Ingress убрано, поскольку на этом VPS нет Traefik. |
| `vps/install-deploy.sh` | Устанавливает на сервере ограниченного пользователя `jobsearch-ci` и принимает его публичный SSH-ключ. |
| `vps/deploy.sh` | Принимает `deploy <SHA>` или `rollback`, обновляет Kubernetes и проверяет состояние API. |

## VPS

K3s с SQLite запущен на Ubuntu с 1 vCPU и примерно 1 ГиБ RAM. На кластере работают CoreDNS, local-path, Job Search API и PostgreSQL с PVC. Для экономии памяти Traefik, ServiceLB и Metrics Server отключены, а Docker-контейнеры мониторинга и стенда ДЗ10 остановлены. Действующий Docker-экземпляр API и его БД продолжают работать. У кластера отдельная база. Деплой проверяется внутри Kubernetes, поэтому перенос старого публичного маршрута для проверки CI/CD не требуется.

Сборка образов и тесты выполняются на GitHub-hosted runner. На VPS служебный пользователь запускает только скрипт доставки. Закреплённый ключ хоста позволяет CI проверять, что SSH подключается к нужному VPS. Для отдельной ВМ используй [инструкцию K3s](https://docs.k3s.io/quick-start) и [требования к ресурсам](https://docs.k3s.io/installation/requirements). На текущем VPS установка проверена в сокращённой конфигурации с сохранённым swap. Kubelet запущен с `fail-swap-on=false`.

## Подключение GitHub Actions

После пуша изменений workflow и успешного пайплайна на сервере проверить версию и состояние:

```bash
sudo k3s kubectl -n jobsearch get pods,pvc
sudo k3s kubectl -n jobsearch get deploy jobsearch-api \
  -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
```