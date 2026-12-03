# ЛР7. Развёртывание job-search-api в Kubernetes

Студент: Саид Наваф. Отчёт: `ЛР7_Саид Наваф_БР1.1.pdf`.

Приложение из ЛР4 (job-search-api, Go + PostgreSQL) развёрнуто в Kubernetes-кластере k3d из трёх узлов (метки зон ru-central1-a/b/d). Вместо Yandex Cloud из дизайна ДЗ7 использован локальный кластер в WSL 2, потому что платёжный аккаунт Yandex Cloud не привязан; расхождения с дизайном описаны в отчёте.

## Кластер и образ

```
k3d cluster create jobsearch --servers 1 --agents 2 --api-port 6550 -p 8081:80@loadbalancer \
  --k3s-node-label topology.kubernetes.io/zone=ru-central1-a@server:0 \
  --k3s-node-label topology.kubernetes.io/zone=ru-central1-b@agent:0 \
  --k3s-node-label topology.kubernetes.io/zone=ru-central1-d@agent:1

docker build -t job-search-api:lab7 ../lab4
k3d image import job-search-api:lab7 -c jobsearch
```

## Приложение (папка k8s)

1. `kubectl apply -f k8s/00-namespace.yaml`
2. Секреты создаются командами (в git не хранятся), значения случайные:
   `kubectl -n prod create secret generic db-credentials --from-literal=password=...`
   `kubectl -n prod create secret generic app-secrets --from-literal=jwt-secret=...`
3. `kubectl apply -f k8s/01-configmap.yaml -f k8s/02-postgres.yaml -f k8s/03-app.yaml -f k8s/04-pdb-hpa.yaml -f k8s/05-ingress.yaml`
4. `kubectl apply -f k8s/06-networkpolicy.yaml`

Приложение: http://jobsearch.localtest.me:8081/api/v1/categories

| Файл | Что описывает |
|---|---|
| 00-namespace.yaml | namespace prod |
| 01-configmap.yaml | несекретная конфигурация (PORT, ENVIRONMENT) |
| 02-postgres.yaml | PostgreSQL: headless Service и StatefulSet с томом |
| 03-app.yaml | Service и Deployment приложения (3 реплики, пробы, лимиты, раскладка по зонам) |
| 04-pdb-hpa.yaml | PodDisruptionBudget (минимум 2) и HPA (3–6 реплик, CPU 60 %) |
| 05-ingress.yaml | Ingress (Traefik), хост jobsearch.localtest.me |
| 06-networkpolicy.yaml | к PostgreSQL только из подов приложения и blackbox-exporter |

## Мониторинг (папка monitoring)

```
kubectl apply -f monitoring/00-namespace.yaml
kubectl -n monitoring create secret generic grafana-admin --from-literal=password=...
kubectl apply -f monitoring/01-prometheus.yaml -f monitoring/02-exporters.yaml -f monitoring/03-loki-promtail.yaml -f monitoring/04-grafana.yaml
```

Prometheus, node-exporter и Promtail (DaemonSet), blackbox-exporter, Loki, Grafana с дашбордом «ЛР7: Мониторинг кластера и приложения». Grafana: http://grafana.localtest.me:8081/ (логин admin, пароль из секрета `grafana-admin`).

## Проверки отказоустойчивости

- удаление пода при идущих запросах: `kubectl -n prod delete pod <имя>`;
- откат версии: `kubectl -n prod set image deployment/job-search-api api=job-search-api:broken`, затем `kubectl -n prod rollout undo deployment/job-search-api`;
- вывод узла: `kubectl drain k3d-jobsearch-agent-1 --ignore-daemonsets --delete-emptydir-data --force`, затем `kubectl uncordon k3d-jobsearch-agent-1`.

## Особенности стенда

- Кластер работает внутри WSL 2 и останавливается вместе с ним; после запуска при необходимости: `k3d cluster start jobsearch`.
- Три «зоны» — метки на узлах одной машины; базу выводить из работы нельзя (том local-path привязан к узлу).
