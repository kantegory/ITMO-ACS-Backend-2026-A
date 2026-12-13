# Развёртывание и CI/CD

## Kubernetes (ЛР7)

Манифесты — `БР1.2/Субботин Александр/labs/lab7/k8s` (kustomize). Локальный стенд — kind
(1 control-plane + 3 воркера с метками зон), облачный — Yandex Managed Kubernetes по дизайну ДЗ7.

```bash
cd "БР1.2/Субботин Александр/labs/lab7"
./scripts/up.sh       # кластер, ingress-nginx, cert-manager, мониторинг, приложение
kubectl get all -n rental
```

Каждый сервис — Deployment (2 реплики, rolling update без простоя, probes, requests/limits,
распределение по зонам) + Service + PodDisruptionBudget. Вход — Ingress
`https://rental.localtest.me` с сертификатом от cert-manager.

## CI/CD

- **ДЗ6** — `.github/workflows/rental-cicd.yml`: тесты → образы в GHCR → деплой на ВМ по SSH.
- **ДЗ8** — `.github/workflows/k8s-cicd.yml`: тесты → образы в GHCR → проверка манифестов и
  пробный деплой в одноразовый кластер kind внутри CI → обновление тегов образов в git →
  Argo CD в кластере сам применяет новую версию (GitOps); откат — отдельный workflow.

## Инфраструктура (ДЗ7)

Terraform для Yandex Cloud — `БР1.2/Субботин Александр/homeworks/hw7/terraform`: VPC в трёх
зонах, NAT, security groups, Container Registry, Managed PostgreSQL, Managed Kubernetes,
Object Storage, Cloud DNS, Lockbox.
