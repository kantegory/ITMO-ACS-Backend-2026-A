# ЛР7: развёртывание в Kubernetes

Сервис аренды недвижимости в кластере Kubernetes по дизайну ДЗ7. Локальный стенд — **kind**
(1 control-plane + 3 воркера с метками зон `ru-central1-a/b/d`); в облаке (Yandex Managed
Kubernetes) применяются те же манифесты, инфраструктура — `homeworks/hw7/terraform`.

```bash
./scripts/up.sh        # кластер + ingress-nginx + cert-manager + metrics-server + мониторинг + приложение
./scripts/checks.sh    # проверки: удаление pod'а, выкатка/откат, drain ноды
./scripts/down.sh      # удалить кластер
```

| Что | Адрес |
|---|---|
| API | https://rental.localtest.me/api/v1/properties |
| Swagger UI (OpenAPI 3, ДЗ9) | https://rental.localtest.me/api-docs |
| Grafana | https://grafana.localtest.me (admin / `kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.admin-password}' \| base64 -d`) |

`*.localtest.me` резолвится в 127.0.0.1; TLS — сертификат локального CA от cert-manager (`curl -k`).

## Структура

```
kind/cluster.yaml              кластер: 4 ноды, метки зон, hostPort 80/443 для ingress
helm/                          values: ingress-nginx, metrics-server, kube-prometheus-stack, blackbox, loki, promtail
k8s/cluster/cert-issuer.yaml   ClusterIssuer'ы cert-manager (локальный CA; пример Let's Encrypt)
k8s/base/                      namespace, ConfigMap, postgres, rabbitmq, 5 сервисов (Deployment+Service+PDB), Ingress
k8s/overlays/local/            теги образов для kind
scripts/                       up.sh, build-images.sh, create-secrets.sh, checks.sh, down.sh
```

Каждый сервис: 2 реплики, `RollingUpdate` (`maxUnavailable: 0`), распределение по зонам
(`topologySpreadConstraints`), `startup/liveness` (TCP) и `readiness` (HTTP `/health` или нативная
gRPC-проба), `requests/limits`, non-root + read-only rootfs, `PodDisruptionBudget minAvailable: 1`,
initContainer ожидания БД. Секреты — `kubectl create secret` (`scripts/create-secrets.sh`), не в git.
